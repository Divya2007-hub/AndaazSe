"""Full speech-segment sessions, using the actual published catalog and local rules."""

from datetime import UTC, datetime
from decimal import Decimal as D
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.api.main import create_workspace


@pytest.fixture(scope="module")
def api(tmp_path_factory):
    with TestClient(
        create_workspace(tmp_path_factory.mktemp("batch") / "test.db")
    ) as c:
        yield c


def session(api, lines):
    sid = api.post("/sessions").json()["session_id"]
    base = "/sessions/" + sid
    rid = str(uuid4())
    path = base + "/recordings/" + rid
    api.put(path, json={"status": "active", "consent": True}).raise_for_status()
    for line in lines:
        api.post(
            base + "/segments",
            json={
                "id": str(uuid4()),
                "recording": rid,
                "text": line,
                "source": "speech",
                "timestamp": datetime.now(UTC).isoformat(),
            },
        ).raise_for_status()
    api.put(path, json={"status": "finished", "consent": True}).raise_for_status()
    final = (
        api.post(base + "/complete", json={"transcript": "Done"})
        .raise_for_status()
        .json()
    )
    assert [
        x["text"] for x in final["reconciliation"]["timeline"] if x["kind"] == "speech"
    ] == lines
    return sid, final


@pytest.mark.parametrize(
    "dish,lines,target",
    [
        (
            "Gajar Ka Halwa",
            [
                "I added 1 kg carrots",
                "I added 200 g sugar",
                "I added a little more sugar",
                "I added some ghee",
                "Stir on low heat until thick",
            ],
            "ghee",
        ),
        (
            "Gajar Ka Halwa",
            [
                "मैंने एक किलो गाजर ली है।",
                "दो सौ ग्राम चीनी डाल दी।",
                "थोड़ा और",
                "थोड़ा सा घी डाल दो।",
                "धीमी आंच पर पकाना।",
            ],
            "ghee",
        ),
        (
            "Poha",
            ["I added 200 g poha", "I added some peanuts", "Stir until soft"],
            "peanuts",
        ),
        (
            "Kheer",
            ["I added 1 litre milk", "I added some rice", "Simmer until thick"],
            "rice",
        ),
        (
            "Gajar Ka Halwa",
            [
                "Add 1 kg carrots, 200 g sugar, a little more sugar and some ghee.",
                "Cook until soft",
            ],
            "ghee",
        ),
    ],
)
def test_batch_saved(api, dish, lines, target):
    sid, state = session(api, lines)
    assert state["estimation"]["dish"] == dish
    saved = (
        api.put(
            "/recipes/" + sid, json={"title": dish, "version": len(state["history"])}
        )
        .raise_for_status()
        .json()
    )
    batch = saved["estimation"]["batch"]
    rows = {i["ingredient"]: i for i in batch["items"]}
    assert len(rows) == len(batch["items"])
    ref = saved["estimation"]["ledger"][target]["reference"]
    values = [D(x["value"]) for x in ref["rows"]]
    assert abs(D(rows[target]["quantity"]) - sum(values) / len(values)) <= D("0.5")
    assert rows[target]["estimated"]
    assert any(
        lines[-1].strip("।") in step["text"]
        for step in saved["reconciliation"]["method"]
    )
    if "sugar" in rows:
        assert rows["sugar"]["quantity"] == "200"
        assert "175 g" in rows["sugar"]["note"]
        assert "milk" in [i["ingredient"] for i in batch["optional"]]


def test_rescale_and_preserve(api):
    _, state = session(
        api,
        [
            "I added 1 kg carrots",
            "I added 100 g sugar",
            "I added a little more sugar",
            "I added 200 g carrots",
            "I added some ghee",
        ],
    )
    batch = state["estimation"]["batch"]
    assert (
        next(i for i in state["ingredients"] if i["ingredient"] == "sugar")["quantity"]
        == "100"
    )
    sugar = next(i for i in batch["items"] if i["ingredient"] == "sugar")
    assert (
        sugar["estimated"] and sugar["quantity"] == "210" and "100 g" in sugar["note"]
    )


def test_unusual_and_exclusion(api):
    _, state = session(
        api, ["I added 1 kg carrots", "I added 900 g sugar", "Do not add milk"]
    )
    batch = state["estimation"]["batch"]
    sugar = next(i for i in batch["items"] if i["ingredient"] == "sugar")
    assert (
        not sugar["estimated"]
        and sugar["quantity"] == "900"
        and "175 g" in sugar["note"]
    )
    assert not any(i["ingredient"] == "milk" for i in batch["optional"])


def test_same_sentence_and_later_scale(api):
    _, state = session(
        api,
        [
            "I added 1 kg carrots, 200 g sugar, a little more and some ghee",
            "Add 200 g more carrots",
            "Stir until soft",
        ],
    )
    batch = state["estimation"]["batch"]
    items = {x["ingredient"]: x for x in batch["items"]}
    assert items["sugar"]["quantity"] == "210"
    assert "200 g" in items["sugar"]["note"]
    assert items["carrots"]["quantity"] == "1200"
    assert state["estimation"]["ledger"]["carrots"]["confirmed"] == "1000"


def test_missing_evidence_keeps_taste_open(api):
    _, state = session(
        api,
        [
            "I added 1 litre milk",
            "I added some rice",
            "Add sugar to taste",
            "Simmer until thick",
        ],
    )
    assert state["estimation"]["dish"] == "Kheer"
    items = {x["ingredient"]: x for x in state["estimation"]["batch"]["items"]}
    assert items["rice"]["estimated"]
    assert items["sugar"]["quantity"] is None
    assert "to taste" in items["sugar"]["phrase"]


def test_small_amounts_require_spoken_evidence_and_review():
    from backend.app.services.batch import finish_batch

    def row(name, phrase, quantity=None):
        return dict(ingredient=name, phrase=phrase, quantity=quantity, estimated=False)

    rows = [row("ginger", "thoda sa adrak"), row("sugar", "itna sa", "5"),
            row("salt", "a little to taste"), row("milk", "milk"),
            row("pepper", "a little pepper"), row("butter", "इतना सा मक्खन")]
    finish_batch({"items": rows}, {"small_amounts": [
        "ginger|2|g", "sugar|3|g", "salt|1|g", "milk|10|ml", "pepper|90|g",
        "butter|4|g", "cardamom|1|g"]}, None)
    assert [r["quantity"] for r in rows] == ["2", "5", None, None, None, "4"]
    assert rows[0]["status"] == rows[5]["status"] == "INFERRED"


def test_chai_comparison_scales_with_liquids(api):
    for cups, expected in [(1, ("3", "1.9")), (2, ("6", "3.8"))]:
        _, state = session(api, [
            "Today we are making masala chai",
            f"Add {cups} cup water",
            f"Add {cups} cup milk",
            "Add a little cardamom",
            "Add some tea leaves",
            "Boil and strain",
        ])
        items = {i["ingredient"]: i for i in state["estimation"]["batch"]["items"]}
        assert (items["cardamom"]["quantity"], items["tea"]["quantity"]) == expected, items
        assert items["cardamom"]["estimated"] and items["tea"]["estimated"]
        assert items["tea"]["unit"] == "tsp"
        assert items["cardamom"]["unit"] == "pod"


def test_chai_vague_hindi_amounts(api):
    _, state = session(api, [
        "आज हम मसाला चाय बनाएंगे",
        "एक कप पानी डालो",
        "एक कप दूध डालो",
        "थोड़ी सी इलायची डालो",
        "इतना सा चायपत्ती डालो",
    ])
    rows = {i["ingredient"]: i for i in state["estimation"]["batch"]["items"]}
    assert rows["cardamom"]["quantity"] and rows["tea"]["quantity"], rows
