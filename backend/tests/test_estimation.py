import json
import sqlite3
from datetime import datetime, timezone
from decimal import Decimal as D
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.app.api.main import create_workspace as create_app
from backend.app.database.references import SQLiteCatalog, DATA, Reference
from backend.app.services.estimation import choose, rank, targets, weighted
from backend.app.services.measures import canonical, normalize


@pytest.fixture
def session(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.app.services.estimation.DEMO_PRIOR", True)
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    path = tmp_path / "db.sqlite"
    with TestClient(create_app(path)) as client:
        base = "/sessions/" + client.post("/sessions").json()["session_id"]

        def say(text):
            body = dict(
                id=str(uuid4()),
                timestamp=datetime.now(timezone.utc).isoformat(),
                source="typed",
                text=text,
            )
            res = client.post(base + "/segments", json=body)
            assert res.is_success, res.text
            return res.json()["proposals"][0]["id"]

        def get():
            return client.get(base).json()["estimation"]

        yield client, base, say, get, path


def test_import(tmp_path):
    with sqlite3.connect(":memory:") as db:
        cat = SQLiteCatalog(db)
        cat.load()
        cat.load()
        refs = cat.all()
        assert len(refs) >= 100 and len({r.dish for r in refs}) >= 90
        assert len([r for r in refs if r.provenance == "published"]) == len(refs)
        bad = tmp_path / "bad.json"
        bad.write_text(json.dumps([{"dish": "invalid"}]))
        with pytest.raises(ValidationError):
            cat.load(bad)


@pytest.mark.parametrize(
    "dish,main,other",
    [
        ("Gajar Ka Halwa", "carrots", "sugar"),
        ("Masala Chai", "milk", "tea"),
        ("Kheer", "milk", "rice"),
        ("Khichdi", "rice", "moong dal"),
        ("Poha", "poha", "peanuts"),
    ],
)
def test_references(dish, main, other):
    with sqlite3.connect(":memory:") as db:
        cat = SQLiteCatalog(db)
        cat.load()
        hits = rank(cat.all(), dish, {main, other}, [])
        assert hits[0][1].dish == dish
        result = targets(
            [r for r in hits if r[1].dish == dish],
            (100, 100, "ml" if main == "milk" else "g"),
            {},
        )
        assert result[other]["matches"] >= 2


def test_retrieval():
    with sqlite3.connect(":memory:") as db:
        cat = SQLiteCatalog(db)
        cat.load()

        def guess(names):
            return choose(rank(cat.all(), None, names, []), names, None)

        assert guess({"milk"}) is None
        assert guess({"carrots", "milk"}) == "Gajar Ka Halwa"
        assert guess({"xyz"}) is None
        fixtures = DATA.with_name("fixtures.json")
        refs = cat.all()
        cat.load(fixtures)
        assert len(cat.all()) == len(refs)
        examples = [
            Reference.model_validate(row) for row in json.loads(fixtures.read_bytes())
        ]
        assert len(examples) == 30
        hit = rank(cat.all(), "carrot halwa", {"carrots"}, ["simmer"], "Punjab", 6)[0]
        assert all(hit[2].values())
        assert not targets([hit], (1, 1, "piece"), {})


def test_statistics():
    mid, mean, lo, hi, ids = weighted(
        [(D(10), 1, "x"), (D(12), 3, "y"), (D(200), 1, "z")]
    )
    assert (mid, mean, lo, hi) == (12, D("11.5"), 10, 12)
    assert ids == ["x", "y"]


@pytest.mark.parametrize(
    "name,count,unit,expected",
    [
        ("gajar", 2, "piece", (100, 144, "g")),
        ("sugar", 1, "cup", (198, 198, "g")),
        ("milk", 1, "cup", (240, 240, "ml")),
        ("oil", 2, "tbsp", (30, 30, "ml")),
        ("tea", 3, "tsp", (15, 15, "ml")),
        ("milk", 1, "litre", (1000, 1000, "ml")),
        ("rice", 1, "kg", (1000, 1000, "g")),
        ("potatoes", 2, "piece", (2, 2, "piece")),
    ],
)
def test_units(name, count, unit, expected):
    assert normalize(name, count, unit)[:3] == expected
    assert canonical("चीनी") == "sugar"


@pytest.mark.parametrize("unit", ["handful", "bowl", "pinch", "spoon"])
def test_unmeasured(unit):
    assert normalize("salt", 1, unit) is None


def test_continuous(session):
    c, b, say, get, path = session
    say("Ek kilo gajar daal di.")
    say("I added 50 g sugar")
    first = say("Thodi si cheeni daal di.")
    old = get()["estimates"][first]
    assert old["range"] and D(old["quantity"]) < 50
    carrot = say("Do gajar aur daal di.")
    state = get()
    assert state["estimates"][carrot]["range"] == ["100", "144"]
    assert state["ledger"]["sugar"]["reference"]["scale"] == ["1100", "1144"]
    assert state["ledger"]["sugar"]["confirmed"] == "50"
    assert len(state["revisions"][first]) == 2
    assert (
        c.post(
            b + "/proposals/" + first,
            json={
                "revision": state["revisions"][first][0]["revision"],
                "estimated": True,
                "quantity": old["quantity"],
                "unit": "g",
            },
        ).status_code
        == 409
    )
    second = say("Thodi aur cheeni daal di.")
    state = get()
    for pid in (first, second):
        assert "quantity" not in state["estimates"][pid]
    assert state["ledger"]["sugar"]["shared_gap"]
    assert state["ledger"]["sugar"]["pooled"]
    assert len(state["ledger"]["sugar"]["unknown"]) == 2
    ghee = say("Thoda sa ghee aur daal diya.")
    say("Stir until golden")
    c.post(b + "/complete", json={"transcript": "Done"})
    for pid in (carrot, ghee):
        rev = get()["revisions"][pid][-1]
        body = dict(
            revision=rev["revision"],
            estimated=True,
            quantity=rev["quantity"],
            unit=rev["unit"],
        )
        for _ in range(2):
            assert c.post(b + "/proposals/" + pid, json=body).is_success
    assert get()["ledger"]["carrots"]["estimated"] == "122"
    assert c.post(b + "/proposals/" + first, json={"keep_unknown": True}).is_success
    assert c.post(b + "/proposals/" + second, json={"dismiss": True}).is_success
    assert get()["ledger"]["sugar"]["confirmed"] == "50"
    final = c.get(b + "/final").json()
    assert final["complete"] and final["instructions"] == ["Stir until golden"]
    url = "/recipes/" + final["session_id"]
    assert c.put(
        url,
        json=dict(
            title="Halwa",
            category="Sweet",
            version=len(final["history"]),
            explanations=True,
        ),
    ).is_success
    with TestClient(create_app(path)) as restored:
        saved = restored.get(url).json()
        assert saved["estimation"]["unknown"][0]["id"] == first
        assert saved["estimation"]["ledger"]["ghee"]["estimated"] != "0"


def test_calibration(session):
    c, b, say, get, _ = session
    pid = say("Ek chutki elaichi")
    assert not get()["estimates"][pid].get("quantity")
    c.put(b + "/settings", json={"profile": "Ma"})
    body = dict(ingredient="elaichi", measure="pinch", quantity="0.3", unit="g")
    assert c.put(b + "/calibrations", json=body).status_code == 422
    for v in ("0.3", "0.5"):
        assert c.put(
            b + "/calibrations", json=dict(body, confirmed=True, quantity=v)
        ).is_success
        assert get()["estimates"][pid]["quantity"] == v
    other = "/sessions/" + c.post("/sessions").json()["session_id"]
    key = get()["profile"][0]["id"]
    assert not c.get(other).json()["estimation"]["profile"]
    c.put(other + "/settings", json={"profile": "Papa"})
    assert c.delete(other + "/calibrations/" + key).status_code == 404
    assert c.delete(b + "/calibrations/" + key).is_success
    assert not get()["estimates"][pid].get("quantity")


def test_repeated_after_acceptance(session):
    c, b, say, get, _ = session
    say("1 kg carrots added")
    pid = say("Thoda sa sugar")
    before = get()["estimates"][pid]["quantity"]
    c.post(
        b + "/proposals/" + pid, json=dict(estimated=True, quantity=before, unit="g")
    )
    say("I added 200 g carrots")
    next_id = say("Thodi aur cheeni daal di")
    assert get()["ledger"]["sugar"]["estimated"] == before
    assert get()["estimates"][next_id]["quantity"]
    assert next_id != pid


def test_volume_engine(session):
    c, b, say, get, _ = session
    for unit in ["cup", "tsp", "tbsp", "ml"]:
        assert c.post(
            b + "/events",
            json=dict(
                action="add",
                transcript="milk",
                ingredient="milk",
                quantity=1,
                unit=unit,
            ),
        ).is_success
    assert get()["ledger"]["milk"]["confirmed"] == "261"
    assert (
        c.post(
            b + "/events",
            json=dict(
                action="add", transcript="milk", ingredient="milk", quantity=1, unit="g"
            ),
        ).status_code
        == 422
    )


def test_no_reference(session):
    _, _, say, get, _ = session
    key = say("Thodi si cheeni")
    assert get()["estimates"][key]["source"] == "Unable to estimate reliably"


def test_personal_bowl(session):
    c, b, say, get, _ = session
    c.put(b + "/settings", json=dict(profile="Dadi"))
    c.put(
        b + "/calibrations",
        json=dict(
            confirmed=True, ingredient="milk", measure="bowl", quantity=180, unit="ml"
        ),
    )
    key = say("Aadha katora doodh")
    assert get()["estimates"][key]["quantity"] == "90"
    assert normalize("all-purpose flour", 1, "cup")[0] == 120
    assert normalize("sugar", 1, "cup")[0] == 198
