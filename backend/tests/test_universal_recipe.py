"""Regression tests for the production projection with offline model fixtures."""

from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app.agents import whole_recipe
from backend.app.api.main import create_workspace
from backend.app.services.batch import finish_batch
from backend.tests.test_batch import session


def replay(client, monkeypatch, lines, inference):
    original = whole_recipe.prepare
    cloud = client.app.state.cloud
    prior = cloud.consent
    monkeypatch.setattr(
        cloud, "consent", lambda sid: prior(sid).model_copy(update={"text": True})
    )

    def prepare(cloud, sid):
        monkeypatch.setenv("ANDAAZ_PROVIDER", "ollama")

        original(cloud, sid)

    monkeypatch.setattr(whole_recipe, "infer", inference)
    monkeypatch.setattr(whole_recipe, "prepare", prepare)
    return session(client, lines)[1]


def test_outside_catalog(tmp_path, monkeypatch):
    def inference(lines):
        return dict(
            model="fixture",
            dish="Calamansi Shrub",
            unclear=[s for s, _ in lines],
            rows=[
                dict(
                    segment=lines[1][0],
                    ingredient="calamansi juice",
                    quantity="150",
                    unit="g",
                    status="CONFIRMED",
                ),
                dict(
                    segment=lines[2][0],
                    ingredient="sugar",
                    quantity=None,
                    unit=None,
                    status="PENDING",
                ),
            ],
            steps=[
                dict(segment=s, id=str(uuid4()), text=text) for s, text in lines[1:]
            ],
            ratios=["sugar|calamansi juice|1|Same weight as juice"],
            suggestions=["3|Stir for 99 minutes", "3|Strain the juice."],
            questions=["How long should it chill?"],
        )

    with TestClient(create_workspace(tmp_path / "unknown.db")) as client:
        r = replay(
            client,
            monkeypatch,
            [
                "Today we are making Calamansi Shrub",
                "Take 150 grams of calamansi juice",
                "Add the same weight of sugar",
                "Chill until cold",
            ],
            inference,
        )
        assert r["estimation"]["dish"].casefold() == "calamansi shrub"
        items = r["estimation"]["batch"]["items"]
        assert len(items) == 2
        sugar = next(i for i in items if i["ingredient"] == "sugar")
        assert sugar["status"] == "INFERRED" and sugar["quantity"] == "150"
        method = r["reconciliation"]["method"]
        assert "99 minutes" not in str(method)
        assert any(m["kind"] == "suggested" for m in method)
        assert r["reconciliation"]["questions"] == ["How long should it chill?"]


def test_provider_failure(tmp_path, monkeypatch):
    attempts = []

    def unavailable(lines):
        attempts.append(lines)
        raise TimeoutError

    with TestClient(create_workspace(tmp_path / "offline.db")) as c:
        result = replay(
            c,
            monkeypatch,
            ["Take 200 g rice", "Add some water", "Simmer until tender"],
            unavailable,
        )
        assert len(attempts) == 1 and not result["reconciliation"]["model"]
        assert result["estimation"]["batch"]["items"][0]["quantity"] == "200"
        assert "tender" in str(result["reconciliation"]["method"])


def test_generic_noun_and_unspoken_actions():
    from backend.app.services.measures import canonical
    assert canonical("The seasoning") == canonical("seasoning")
    assert whole_recipe.unsupported_detail("Peel and grate.", "take some carrots")
    assert not whole_recipe.unsupported_detail("Wash the rice.", "चावल को धो लो")


def test_untrusted_ratios():
    batch = {
        "items": [
            dict(
                ingredient=n,
                quantity=q,
                spoken_quantity=q,
                unit="g" if q else None,
                phrase="",
                estimated=False,
            )
            for n, q in [("fonio", "120"), ("salt", None), ("water", None)]
        ]
    }
    finish_batch(
        batch,
        {
            "ratios": [
                "salt|fonio|NaN|invalid numeric value",
                "fonio|fonio|2|cannot change this",
                "water|fonio|1|first basis",
                "water|fonio|3|second basis",
            ]
        },
        None,
    )
    assert [i["quantity"] for i in batch["items"]] == ["120", None, None]


def test_no_anchor_and_noise(tmp_path, monkeypatch):
    with TestClient(create_workspace(tmp_path / "noise.db")) as c:

        def inference(lines):
            return dict(
                model="fixture",
                dish="Maggi Noodles",
                rows=[
                    dict(
                        segment=lines[2][0],
                        ingredient="food color",
                        quantity=None,
                        unit=None,
                        status="PENDING",
                    )
                ],
                steps=[
                    dict(segment=s, id=str(uuid4()), text=t)
                    for (s, _), t in zip(
                        lines[1:],
                        [
                            "Add some oil.",
                            "Add the spice color.",
                            "Add noodles and mix.",
                        ],
                    )
                ],
            )

        r = replay(
            c,
            monkeypatch,
            [
                "आज हम मग्गी बनाने वाली है। हम हंड्रेड एंड",
                "ओआईएल डालेंगे।",
                "का कलर डालेंगे।",
                "मग्गी डालेंगे और मिक्स कर लेंगे।",
            ],
            inference,
        )
        items = {i["ingredient"]: i for i in r["estimation"]["batch"]["items"]}
        assert "food color" not in items and "spice color" not in str(
            r["reconciliation"]["method"]
        )
        assert items["water"]["quantity"] == "210" and items["water"]["estimated"]
        assert (
            items["maggi noodles"]["quantity"] == "70"
            and not items["maggi noodles"]["spoken_quantity"]
        )
        assert items["oil"]["status"] == "NEEDS_CONFIRMATION"
