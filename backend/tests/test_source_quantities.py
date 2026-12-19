"""Evidence binding and projection. No model credentials or network required."""

from decimal import Decimal
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.app.api.main import create_workspace
from backend.app.integrations import food_images
from backend.app.services.batch import metric
from backend.app.services.quantities import bind
from backend.tests.test_batch import session
from backend.tests.test_universal_recipe import replay


@pytest.mark.parametrize(
    "phrase,food,value,unit",
    [
        ("एक केला", "केला", 1, "piece"),
        ("दो बर्फ के टुकड़े", "बर्फ", 2, "piece"),
        ("आधा किलो चावल", "चावल", 500, "g"),
        ("डेढ़ चम्मच तेल", "तेल", 1.5, "spoon"),
        ("ढाई कटोरी पोहा", "पोहा", 2.5, "bowl"),
        ("सवा कप दही", "दही", 1.25, "cup"),
        ("पौना लीटर दूध", "दूध", 750, "ml"),
        ("मुट्ठी भर पुदीना", "पुदीना", 1, "handful"),
        ("dhai katori dahi", "dahi", 2.5, "bowl"),
        ("1/2 kg pears", "pears", 500, "g"),
        ("two hundred grams rice", "rice", 200, "g"),
        ("2½ cups farro", "farro", 2.5, "cup"),
        ("one more pear", "pear", 1, "piece"),
        ("a quarter cup milk", "milk", 0.25, "cup"),
        ("1.75 teaspoons salt", "salt", 1.75, "tsp"),
        ("2 optional ice cubes", "ice cubes", 2, "piece"),
    ],
)
def test_bind(phrase, food, value, unit):
    result = bind(phrase, food)
    assert metric(result["quantity"], result["unit"]) == (Decimal(str(value)), unit)


@pytest.mark.parametrize(
    "phrase", ["पांच से छह", "५ से ६", "5–6", "five to six", "paanch se chhe"]
)
def test_range(phrase):
    assert bind(phrase + " berries", "berries") == dict(
        quantity="5", upper="6", unit="piece"
    )


@pytest.mark.parametrize(
    "source,noun,evidence",
    [
        ("Blend milk 1 minute", "milk", "1"),
        ("Serve in one glass", "milk", "one glass"),
        ("Heat milk 180 degrees", "milk", "180"),
        ("Serves 4 people", "people", "4"),
        ("one papaya and some yogurt", "yogurt", "one"),
        ("5 g ginger and some honey", "honey", "5 g"),
    ],
)
def test_wrong_link(source, noun, evidence):
    assert not bind(source, noun, evidence)


def test_projections(tmp_path, monkeypatch):
    def analyze(lines):
        items = [
            (0, "pears", "2", "piece", "required", None),
            (0, "berries", "5", "piece", "required", "6"),
            (1, "milk", None, None, "required", None),
            (2, "mint", "2", "piece", "optional", None),
            (3, "milk", "20", "ml", "conditional", None),
        ]
        return dict(
            dish="Garden shake",
            model="fixture",
            unclear=[],
            steps=[dict(id=str(uuid4()), segment=s, text=t) for s, t in lines],
            rows=[
                dict(
                    segment=lines[n][0],
                    ingredient=name,
                    quantity=q,
                    unit=u,
                    role=role,
                    upper=upper,
                    spoken=name,
                    status="CONFIRMED" if q else "PENDING",
                )
                for n, name, q, u, role, upper in items
            ],
        )

    with TestClient(create_workspace(tmp_path / "food.sqlite")) as c:
        r = replay(
            c,
            monkeypatch,
            [
                "Take two pears and five to six berries",
                "Add some milk",
                "Optional two mint leaves",
                "If thick add 20 ml milk",
                "Pour into one glass",
            ],
            analyze,
        )
        rows = r["estimation"]["batch"]["items"]
        assert not any(i["unit"] == "glass" for i in rows)
        assert [
            (i["role"], i["quantity"]) for i in rows if i["ingredient"] == "milk"
        ] == [("required", None), ("conditional", "20")]
        assert next(i for i in rows if i["ingredient"] == "berries")["upper"] == "6"
        assert next(i for i in rows if i["ingredient"] == "mint")["role"] == "optional"


def test_spoken_ratio(tmp_path):
    with TestClient(create_workspace(tmp_path / "ratio.sqlite")) as c:
        r = session(
            c,
            [
                "Use one cup of quinoa.",
                "Add twice as much water as quinoa.",
                "Cook for 15 minutes.",
            ],
        )[1]
        water = next(
            i for i in r["estimation"]["batch"]["items"] if i["ingredient"] == "water"
        )
        assert (water["quantity"], water["unit"], water["estimated"]) == (
            "2",
            "cup",
            True,
        )


def test_image_cache_and_input(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(
        food_images,
        "lookup",
        lambda client, name, dish: calls.append((name, dish)) or {"image": "ok"},
    )
    for name in ["https://invalid.org", "...", "x" * 61]:
        assert not food_images.resolve(tmp_path / "db", name, False)
    for _ in range(2):
        assert food_images.resolve(tmp_path / "db", "Gajar", False)["image"] == "ok"
    assert calls == [("carrots", False)]


def test_license_and_image_validation():
    with pytest.raises(ValueError):
        food_images.license_info(
            {"extmetadata": {"LicenseShortName": {"value": "All rights reserved"}}}
        )
    for body, mime in [(b"<svg>", "image/svg+xml"), (b"x" * 2500001, "image/jpeg")]:
        with httpx.Client(
            transport=httpx.MockTransport(
                lambda req: httpx.Response(
                    200, headers={"content-type": mime}, content=body
                )
            )
        ) as client:
            with pytest.raises(ValueError):
                food_images.fetch(client, "https://example.org", image=True)
