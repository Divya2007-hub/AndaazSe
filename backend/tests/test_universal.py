import json
from datetime import UTC, datetime
from decimal import Decimal as D
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.api.main import create_workspace
from backend.app.database.references import DATA, Reference
from backend.app.integrations.discovery import CookbookFeed, decode
from backend.app.services.averages import compare


def example(i, a, b):
    return Reference.model_validate(
        dict(
            id=f"test-{i}",
            dish="Test dessert",
            main="carrots",
            aliases=[],
            region="",
            method="",
            servings=None,
            ingredients={
                "carrots": {"quantity": a, "unit": "g"},
                "sugar": {"quantity": b, "unit": "g"},
            },
            url=f"https://example.org/{i}",
            source="test",
            notes="",
            quality=".5",
            validation="validated",
            provenance="published",
        )
    )


@pytest.mark.parametrize(
    "scale,expected", [(1000, "210"), (1200, "252"), (500, "105"), (2000, "420")]
)
def test_illustrative(scale, expected):
    refs = [
        example(i, a, b)
        for i, (a, b) in enumerate(
            [(1000, 200), (500, 100), (2000, 500), (1000, 150), (500, 125)]
        )
    ]

    def calc():
        return compare(
            refs, {"carrots": D(scale)}, {"carrots": "g"}, preferences={"sugar": 80}
        )[0]["sugar"]

    assert calc()["mean"] == expected
    assert D(calc()["personal"]) == D(expected) * D(".8")
    refs.append(refs[0])
    refs.append(example(6, 1000, 200))
    assert calc()["matches"] == 5 and len(calc()["excluded"]) == 2
    refs.append(example(7, 1000, 900))
    assert calc()["matches"] == 6 and D(calc()["mean"]) == D(scale) * D(".325")
    refs.append(example(8, 1000, 250).model_copy(update={"variant": "condensed milk"}))
    assert calc()["matches"] == 6


@pytest.mark.parametrize("size", [1, 3, 9, 30])
def test_all(size):
    refs = [example(i, 1000, 100 + i) for i in range(size)]
    t = compare(refs, {"carrots": D(1000)}, {"carrots": "g"})[0]["sugar"]
    assert D(t["mean"]) == 100 + D(size - 1) / 2
    assert len(t["rows"]) == size and t["rows"][0]["url"]


def test_multi():
    refs = [
        Reference.model_validate(r)
        for r in json.loads(DATA.read_bytes())
        if r["dish"] == "Masala Chai"
    ]
    units = {"milk": "ml", "water": "ml"}
    result, errors = compare(refs, {"milk": D(100), "water": D(900)}, units)
    assert "tea" not in result and "Conflicting" in errors["tea"][0]["reason"]
    result, _ = compare(refs, {"milk": D(250), "water": D(250)}, units)
    assert result["tea"]["matches"] == 1 and result["tea"]["mean"] == "10"
    assert any(
        "Missing" in e["reason"]
        for e in compare(refs, {"milk": D(250)}, units)[0]["sugar"]["excluded"]
    )


def test_offline(monkeypatch):
    import httpx

    def fail(*args, **kwargs):
        raise httpx.ConnectTimeout("offline")

    monkeypatch.setattr(httpx, "stream", fail)
    f = CookbookFeed()
    assert f.search("new dish") == []
    assert f.retry > 0
    assert not list(decode([{"url": "http://localhost/", "name": "untrusted"}]))


@pytest.fixture(scope="module")
def api(tmp_path_factory):
    with TestClient(
        create_workspace(tmp_path_factory.mktemp("universal") / "db.sqlite")
    ) as c:
        yield c


@pytest.mark.parametrize(
    "dish,name,q,unit,other",
    [
        ("Gajar Ka Halwa", "carrots", 1000, "g", "sugar"),
        ("Masala Chai", "milk", 250, "ml", "tea"),
        ("Dal Tadka", "toor dal", 200, "g", "water"),
        ("Khichdi", "rice", 100, "g", "moong dal"),
        ("Paneer Butter Masala", "paneer", 200, "g", "tomatoes"),
        ("Dhokla", "gram flour", 160, "g", "water"),
        ("Kheer", "milk", 1000, "ml", "rice"),
        ("Poha", "poha", 200, "g", "peanuts"),
        ("Aloo Paratha", "wheat flour", 240, "g", "potatoes"),
    ],
)
def test_finish(api, dish, name, q, unit, other):
    b = "/sessions/" + api.post("/sessions").json()["session_id"]
    api.put(b + "/dish", json={"name": dish}).raise_for_status()
    api.post(
        b + "/events",
        json=dict(
            action="add", ingredient=name, quantity=q, unit=unit, transcript=name
        ),
    ).raise_for_status()
    api.post(
        b + "/events", json=dict(action="instruction", transcript="Stir gently")
    ).raise_for_status()
    final = (
        api.post(b + "/complete", json={"transcript": "Done"}).raise_for_status().json()
    )
    ref = final["estimation"]["ledger"][other]["reference"]
    assert ref["rows"] and len(final["ingredients"]) == 1
    print(dish, other, ref["mean"], ref["unit"], ref["matches"])
    assert api.put(
        b.replace("sessions", "recipes"),
        json=dict(title=dish, category="test", version=len(final["history"])),
    ).raise_for_status().json()["instructions"] == ["Stir gently"]


def test_spoken(api):
    b = "/sessions/" + api.post("/sessions").json()["session_id"]
    rid = str(uuid4())
    api.put(
        b + "/recordings/" + rid, json=dict(consent=True, status="active")
    ).raise_for_status()

    def say(text):
        api.post(
            b + "/segments",
            json=dict(
                id=str(uuid4()),
                recording=rid,
                source="speech",
                text=text,
                timestamp=datetime.now(UTC).isoformat(),
            ),
        ).raise_for_status()
        return api.get(b).json()["estimation"]["ledger"]

    say("गाजर का हलवा")
    say("मैंने एक किलो गाजर ली है।")
    assert say("थोड़ी सी चीनी डाल दो।")["sugar"]["reference"]["mean"] == "175"
    assert say("दो सौ ग्राम गाजर और डाल दी।")["sugar"]["reference"]["mean"] == "210"
    assert say("तीस ग्राम चीनी और डाल दी।")["sugar"]["reference"]["remaining"] == "180"
    api.put(b + "/settings", json={"profile": "Dadi"}).raise_for_status()
    taste = api.put(
        b + "/taste", json={"confirmed": True, "ingredient": "sugar", "percent": 80}
    ).json()["estimation"]["ledger"]["sugar"]["reference"]
    assert taste["mean"] == "210" and taste["personal"] == "168"
    for text in [
        "गाजर नरम हो जाए तब दूध डालना।",
        "गाजर का रंग थोड़ा गहरा हो जाए।",
        "धीमी आंच पर पकाना।",
        "जब दूध सूख जाए तब घी डालना।",
    ]:
        say(text)
    say("थोड़ी सी चीनी और डाल दी।")
    row = say("थोड़ी सी चीनी और डाल दी।")["sugar"]
    assert row["confirmed"] == "30" and len(row["unknown"]) == 2
    final = (
        api.post(b + "/complete", json={"transcript": "Done"}).raise_for_status().json()
    )
    assert len(final["instructions"]) >= 5 and len(final["ingredients"]) == 2
    assert "frames" not in api.get(b + "/capture").json()


def test_normalization():
    r = example(1, 1000, 200)
    r.ingredients["carrots"].quantity = D("1")
    r.ingredients["carrots"].unit = "kg"
    result, _ = compare([r], {"carrots": D(1200)}, {"carrots": "g"})
    assert result["sugar"]["mean"] == "240"


def test_remote_validation():
    base = dict(
        name="Test soup",
        url="https://www.myplate.gov/recipes/test",
        license="https://www.usda.gov/policies-and-links",
        recipeIngredient=["1 cup water", "2 cups rice"],
    )
    assert not list(decode([dict(base, url="https://www.myplate.gov.evil.example/")]))
    assert not list(
        decode([dict(base, recipeIngredient=["1 cup water", "<script>bad</script>"])])
    )


def test_dynamic_cache(api, monkeypatch):
    from backend.app.integrations.discovery import feed

    r = example(90, 500, 25)
    monkeypatch.setattr(feed, "search", lambda dish: [r])
    b = "/sessions/" + api.post("/sessions").json()["session_id"]
    api.put(b + "/dish", json=dict(name=r.dish, discover=True)).raise_for_status()
    monkeypatch.setattr(feed, "search", lambda dish: [])
    api.put(b + "/dish", json=dict(name=r.dish, discover=True)).raise_for_status()
    result = (
        api.post(
            b + "/events",
            json=dict(
                action="add",
                ingredient="carrots",
                quantity=1000,
                unit="g",
                transcript="carrots",
            ),
        )
        .raise_for_status()
        .json()
    )
    assert result["estimation"]["ledger"]["sugar"]["reference"]["mean"] == "50"


@pytest.mark.parametrize("calibrated", [False, True])
def test_master_demo(api, calibrated):
    b = "/sessions/" + api.post("/sessions").json()["session_id"]
    transcript = "Sabse pehle do katori gajar le lo. Ab ismein do chamach ghee daalenge. Thodi si chini daal dena. Isko achhe se bhun lo. Jab gajar soft ho jaye tab doodh daalna. Phir isko pakne dena jab tak doodh achhe se reduce na ho jaye."
    api.post(
        b + "/segments",
        json=dict(
            id=str(uuid4()),
            source="speech",
            text=transcript,
            timestamp=datetime.now(UTC).isoformat(),
        ),
    ).raise_for_status()
    state = api.get(b).json()
    assert state["estimation"]["dish"] == "Gajar Ka Halwa"
    assert len(state["instructions"]) == 6
    assert not state["ingredients"]
    veg, oil, sugar, milk = state["estimation"]["variables"]
    assert (veg["quantity"], veg["unit"], veg["status"]) == ("2", "bowl", "CONFIRMED")
    assert oil["quantity"] == "2" and oil["unit"] == "spoon"
    assert sugar["status"] == milk["status"] == "PENDING"
    if not calibrated:
        final = (
            api.post(b + "/complete", json={"transcript": "End recording"})
            .raise_for_status()
            .json()
        )
        assert {v["ingredient"] for v in final["reconciliation"]["unresolved"]} == {
            "milk",
            "sugar",
        }
        return
    api.put(b + "/settings", json={"profile": "Demo cook"}).raise_for_status()
    api.put(
        b + "/calibrations",
        json=dict(
            confirmed=True, ingredient="carrots", measure="bowl", quantity=250, unit="g"
        ),
    ).raise_for_status()
    state = (
        api.post(b + "/complete", json={"transcript": "End recording"})
        .raise_for_status()
        .json()
    )
    candidate = state["estimation"]["variables"][2]
    assert state["estimation"]["variables"][3]["status"] == "INFERRED"
    assert not state["reconciliation"]["unresolved"]
    assert candidate["status"] == "INFERRED" and candidate["quantity"] == "87.5"
    assert len(state["estimation"]["revisions"][candidate["id"]]) >= 2
    assert not state["ingredients"]
    edited = (
        api.put(
            b + "/directions/" + candidate["id"],
            json=dict(ingredient="sugar", quantity=80, unit="g", confirmed=True),
        )
        .raise_for_status()
        .json()
    )
    assert edited["estimation"]["variables"][2]["status"] == "CONFIRMED"
    assert "jab tak doodh" in edited["reconciliation"]["method"][-1]["text"]


def test_gujarati(api):
    b = "/sessions/" + api.post("/sessions").json()["session_id"]
    for text in ["એક કિલો ગાજર નાખી", "ધીમા તાપે શેકો"]:
        api.post(
            b + "/segments",
            json=dict(
                id=str(uuid4()),
                source="speech",
                text=text,
                timestamp=datetime.now(UTC).isoformat(),
            ),
        ).raise_for_status()
    state = api.get(b).json()
    assert state["ingredients"][0]["quantity"] == "1000"
    assert state["instructions"] == ["ધીમા તાપે શેકો"]
