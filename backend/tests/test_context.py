from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.api.main import create_app
from backend.app.integrations.reasoning import Bedrock


@pytest.fixture
def kitchen(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    path = tmp_path / "context.sqlite"
    with TestClient(create_app(path)) as c:
        base = "/sessions/" + c.post("/sessions").json()["session_id"]

        def say(text):
            data = dict(
                id=str(uuid4()),
                text=text,
                source="typed",
                timestamp=datetime.now(timezone.utc).isoformat(),
            )
            for _ in range(2):
                r = c.post(base + "/segments", json=data)
                assert r.status_code == 200, r.text
            return r.json()["proposals"]

        yield c, base, say, lambda: c.get(base).json(), path


@pytest.mark.parametrize(
    "dish,text,expected",
    [
        ("Masala chai", "I added 1 litre milk and 10 g chai", ["milk", "tea"]),
        (
            "Moong dal halwa",
            "I added 100 g moong dal and 20 g ghee",
            ["moong dal", "ghee"],
        ),
        (
            "Aloo paratha",
            "I added 200 g aloo and 500 g atta",
            ["potatoes", "wheat flour"],
        ),
        ("Khichdi", "100 ग्राम चावल और 50 ग्राम मूंग दाल डाल दिया", ["rice", "moong dal"]),
        ("Poha", "I added 100 g poha and 10 g peanuts", ["poha", "peanuts"]),
        ("Kheer", "एक लीटर दूध और सौ ग्राम चावल डाल दिया", ["milk", "rice"]),
    ],
)
def test_dishes(kitchen, dish, text, expected):
    c, url, say, state, path = kitchen
    say(dish)
    say(text)
    assert state()["context"]["dish"] == dish.lower()
    assert [x["ingredient"] for x in state()["ingredients"]] == expected
    assert len(state()["history"]) == 2
    with TestClient(create_app(path)) as restored:
        assert restored.get(url).json() == state()


def test_correct(kitchen):
    c, url, say, state, _ = kitchen
    say("Ek kilo gajar daal di")
    target = state()["latest"]
    p = say("Nahi, ek kilo nahi, aadha kilo.")[0]
    assert p["target"] == target and p["review"]
    assert state()["ingredients"][0]["quantity"] == "1000"
    for _ in range(2):
        assert c.post(url + "/proposals/" + p["id"], json={}).is_success
    assert Decimal(state()["ingredients"][0]["quantity"]) == 500
    assert len(state()["history"]) == 2
    say("200 gram gajar aur daal di")
    assert Decimal(state()["ingredients"][0]["quantity"]) == 700
    assert say("another 20 g of it")[0]["ingredient"] == "carrots"
    assert say("Ab thodi aur daal do")[0]["quantity"] is None


def test_plan(kitchen):
    _, _, say, state, _ = kitchen
    say("I will add 1 litre milk")
    assert not state()["ingredients"]
    assert say("Doodh daal diya")[0]["action"] == "confirm"
    assert not state()["planned"]
    assert state()["ingredients"][0]["quantity"] == "1000"
    assert say("Baad mein doodh daalenge")[0]["action"] == "plan"


@pytest.mark.parametrize(
    "phrase",
    [
        "Cheeni abhi mat daalna",
        "Abhi halwa ready nahi hua",
        "Halwa abhi taiyar nahi hai",
        "Call me after school",
        "Mix music",
        "Buy 2 kg rice",
        "Turn on the TV",
    ],
)
def test_no_action(kitchen, phrase):
    _, _, say, state, _ = kitchen
    assert say(phrase)[0]["action"] in ("negative", "ignore")
    assert not state()["history"] and not state()["context"]["pending"]


@pytest.mark.parametrize(
    "phrase",
    [
        "Thoda sa",
        "Thoda aur",
        "Ek mutthi",
        "Ek chutki elaichi",
        "Aadha katora",
        "Do gajar",
        "Swad anusar",
        "Andaaz se",
        "Do chamach ghee aur daal diya",
    ],
)
def test_ambiguous(kitchen, phrase):
    _, _, say, state, _ = kitchen
    p = say(phrase)[0]
    assert p["phrase"] == phrase and p["quantity"] is None
    assert p["status"] == "unresolved"
    assert not state()["ingredients"]


def test_steps(kitchen):
    _, _, say, state, _ = kitchen
    say("Chop potatoes and grate carrots then stir and simmer")
    for text in (
        "Jab tak doodh sookh na jaaye.",
        "Jab ghee alag hone lage.",
        "Halka golden hone tak bhuno.",
    ):
        say(text)
    assert len(state()["instructions"]) == 7
    for text in ("Doodh sookh gaya", "Doodh taiyar hai"):
        assert say(text)[0]["action"] == "cue"
    for text in (
        "Hamara gajar ka halwa ban gaya",
        "Bas, hamara halwa taiyar hai.",
        "हमारा गाजर का हलवा बन गया",
    ):
        assert say(text)[-1]["action"] == "completion"
        assert not state()["complete"]


def test_fragment_and_substitution(kitchen):
    c, url, say, state, _ = kitchen
    say("Add 200 grams")
    p = say("carrots")[0]
    assert len(p["segment_ids"]) == 2 and p["quantity"] == "200"
    assert c.post(url + "/proposals/" + p["id"], json={}).is_success
    p = say("Replace carrots with 300 g aloo")[0]
    assert p["replacement"] == "potatoes"
    c.post(url + "/proposals/" + p["id"], json={})
    p = say("Remove potatoes")[0]
    c.post(url + "/proposals/" + p["id"], json={})
    assert not state()["ingredients"]


def test_review(kitchen):
    c, url, say, state, _ = kitchen
    say("Ek kilo gajar le lo")
    say("Nahi, ek kilo nahi, aadha kilo")
    assert len(state()["context"]["pending"]) == 1
    say("Thodi cheeni")
    say("20 grams")
    pending = state()["context"]["pending"]
    assert len(pending) == 2 and pending[-1]["quantity"] == "20"
    c.post(url + "/complete", json={"transcript": "Done"})
    for p in pending:
        assert c.post(
            url + "/proposals/" + p["id"], json={"estimated": True}
        ).is_success
    assert state()["complete"] and not state()["context"]["pending"]
    assert all(i["estimated"] for i in state()["ingredients"])
    assert len(c.get(url + "/reasoning").json()) == 4


def test_unknown_isolation(kitchen):
    c, url, say, state, _ = kitchen
    say("I added 100 g rice")
    p = say("I added 10 g sumac")[0]
    assert p["ingredient"] == "sumac" and p["review"]
    other = "/sessions/" + c.post("/sessions").json()["session_id"]
    assert c.post(other + "/proposals/" + p["id"], json={}).status_code == 404
    assert not c.get(other).json()["context"]["pending"]


@pytest.mark.parametrize("invalid", [True, False])
def test_fallback(kitchen, monkeypatch, invalid):
    def broken(*args):
        if invalid:
            return {"events": [{"action": "delete", "quantity": -100}]}
        raise TimeoutError

    monkeypatch.setenv("ANDAAZ_PROVIDER", "bedrock")
    monkeypatch.setattr(Bedrock, "extract", broken)
    _, _, say, state, _ = kitchen
    say("I added 100 g sugar")
    assert state()["context"]["provider"] == "Local rules (fallback)"
    assert state()["ingredients"][0]["quantity"] == "100"


def test_link_late_evidence(kitchen):
    from io import BytesIO

    from PIL import Image

    c, url, say, state, _ = kitchen
    rid = str(uuid4())
    c.put(url + "/recordings/" + rid, json={"consent": True, "status": "active"})
    say("Stir until golden")
    say("Thoda sa namak")
    out = BytesIO()
    Image.new("RGB", (16, 16)).save(out, "JPEG")
    key = c.post(
        url + "/frames/" + rid,
        content=out.getvalue(),
        headers={"Content-Type": "image/jpeg"},
        params={"timestamp": datetime.now(timezone.utc).isoformat()},
    ).json()["id"]
    for section in ["step_evidence", "pending"]:
        assert state()["context"][section][0]["evidence"] == [key]
    c.delete(url + "/frames/" + key)
    assert state()["context"]["pending"][0]["evidence"] == []


def test_live_context(kitchen):
    c, url, say, state, _ = kitchen
    with c.websocket_connect(url + "/ws") as ws:
        ws.receive_json()
        say("Do gajar")
        data = ws.receive_json()
        assert data["context"]["pending"] == state()["context"]["pending"]
        pid = data["context"]["pending"][0]["id"]
        c.post(url + "/proposals/" + pid, json={"quantity": 2, "unit": "piece"})
        assert ws.receive_json()["ingredients"][0]["quantity"] == "2"


def test_plan_missing_amount(kitchen):
    _, _, say, state, _ = kitchen
    say("Baad mein doodh daalenge")
    say("Doodh daal diya")
    pending = state()["context"]["pending"]
    assert len(pending) == 1 and pending[0]["action"] == "add"
    assert not state()["ingredients"]


def test_multiple_references_uncertain(kitchen):
    _, _, say, state, _ = kitchen
    say("I added 10 g sugar and 20 g ghee")
    p = say("another 20 grams of it")[0]
    assert not p["ingredient"] and p["review"]
    assert len(state()["history"]) == 2
