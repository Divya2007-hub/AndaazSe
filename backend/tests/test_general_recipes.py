"""Recordings with compound ingredients and recipes outside the catalog."""

import pytest

from backend.tests.test_batch import TestClient, create_workspace, session


@pytest.mark.parametrize(
    "words,expected",
    [
        (
            [
                "We are making mushroom risotto",
                "Add 250 grams of arborio rice",
                "Add mushrooms 200 grams",
                "Add some stock",
                "Stir until creamy",
            ],
            {
                "arborio rice": ("250", "g"),
                "mushrooms": ("200", "g"),
                "stock": (None, None),
            },
        ),
        (
            [
                "We are making mango pickle",
                "Add 1 kg mangoes",
                "Add some mustard oil",
                "Mix gently",
            ],
            {"mangoes": ("1000", "g"), "mustard oil": ("720", "ml")},
        ),
        (
            [
                "We are making paneer butter masala",
                "Take 200 g paneer",
                "Add some butter and tomatoes",
                "Simmer until thick",
            ],
            {"paneer": ("200", "g"), "butter": ("30", "ml"), "tomatoes": ("300", "g")},
        ),
        (
            [
                "We are making tomato pasta",
                "Add 200 grams of pasta",
                "Add 100 grams tomatoes",
                "Oil two spoons",
                "Add some garlic",
                "Toss until coated",
            ],
            {
                "pasta": ("200", "g"),
                "tomatoes": ("100", "g"),
                "oil": ("2", "spoon"),
                "garlic": (None, None),
            },
        ),
    ],
)
def test_spoken_recipes(tmp_path, monkeypatch, words, expected):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    with TestClient(create_workspace(tmp_path / "db")) as client:
        _, s = session(client, words)
    e = s["estimation"]
    assert e["dish"].lower() == words[0].split("making ")[1]
    rows = e["batch"]["items"]
    assert len(rows) == len(expected)
    assert {i["ingredient"]: (i["quantity"], i["unit"]) for i in rows} == expected
    assert words[-1] in s["reconciliation"]["method"][-1]["text"]
