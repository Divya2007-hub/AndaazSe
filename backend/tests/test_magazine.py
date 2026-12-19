from decimal import Decimal

from backend.app.database.references import DATA, Reference
from backend.app.integrations import food_images
from backend.app.services.averages import compare
from backend.app.services.batch import spoken_scales
from backend.app.services.estimation import choose, rank
from pydantic import TypeAdapter


def test_compound_title_and_scaled_references():
    refs = TypeAdapter(list[Reference]).validate_json(DATA.read_bytes())
    title = "Homemade Strawberry-Banana Smoothie"
    names = {"strawberry", "banana", "milk"}
    ranked = rank(refs, title, names, [])
    dish = choose(ranked, names, title)
    assert dish == "Strawberry Banana Smoothie"
    matched = [r for _, r, _ in ranked if r.dish == dish]
    confirmed, units = {}, {}
    spoken_scales(
        [dict(ingredient="strawberries", quantity="2", unit="cup", phrase="two cups")],
        confirmed, units,
    )
    targets, _ = compare(matched, confirmed, units)
    assert confirmed == {"strawberry": Decimal(480)}
    assert targets["milk"]["matches"] == 2
    assert targets["milk"]["target"] == ["120", "160"]
    assert targets["banana"]["mean"] == "1"
    assert not compare(matched, {}, {})[0]


def test_exact_commons_filename_only(monkeypatch):
    def fetch(client, url, params):
        if "wikipedia" in url:
            return {}
        return {
            1: {"title": "File:Quince cloud cake.jpg"},
            2: {"title": "File:Quince_cloud_02.jpg"},
        }

    monkeypatch.setattr(food_images, "fetch", fetch)
    monkeypatch.setattr(food_images, "licensed_image", lambda c, f, d: {"file": f})
    assert food_images.lookup(None, "quince cloud", True) == {"file": "Quince_cloud_02.jpg"}
    assert not food_images.lookup(None, "apple cloud", True)


def test_private_magazine_and_cover_lifecycle(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.app.api.cookbook.food_photo_allowed", lambda data: True)
    from io import BytesIO
    from uuid import uuid4

    from fastapi.testclient import TestClient
    from PIL import Image

    from backend.app.api.main import create_app

    origin = "http://127.0.0.1:5173"
    app = create_app(tmp_path / "accounts.sqlite")
    with TestClient(app, base_url=origin, headers={"Origin": origin}) as client:
        owner = dict(name="cook@example.org", password=str(uuid4()))
        client.post("/auth/register", json=owner).raise_for_status()
        sid = client.post("/sessions").json()["session_id"]
        session = "/sessions/" + sid
        path = "/recipes/" + sid
        photo = path + "/photos/cover"
        client.post(session + "/events", json=dict(
            action="add", ingredient="dal", quantity=200, unit="g", transcript="dal"
        )).raise_for_status()
        client.post(session + "/complete", json=dict(transcript="done")).raise_for_status()
        for title in ("Dal", "Family dal"):
            client.put(path, json=dict(title=title, version=2)).raise_for_status()
            assert [r["title"] for r in client.get("/recipes").json()] == [title]
        versions = set()
        for colour in ("red", "blue"):
            stream = BytesIO()
            Image.new("RGB", (500, 500), colour).save(stream, format="PNG")
            response = client.put(photo, content=stream.getvalue()).raise_for_status()
            versions.add(response.json()["cover"])
        assert len(versions) == 2 and client.get(photo).is_success
        previous = client.get(photo).content
        assert len(previous) <= 200_000
        monkeypatch.setattr("backend.app.api.cookbook.food_photo_allowed", lambda data: False)
        assert client.put(photo, content=stream.getvalue()).status_code == 422
        def unavailable(data):
            raise TimeoutError()
        monkeypatch.setattr("backend.app.api.cookbook.food_photo_allowed", unavailable)
        assert client.put(photo, content=stream.getvalue()).status_code == 503
        assert client.get(photo).content == previous
        client.post("/auth/logout").raise_for_status()
        assert client.get("/recipes").status_code == 401
        client.post("/auth/register", json=dict(
            name="guest@example.org", password=str(uuid4())
        )).raise_for_status()
        assert client.get("/recipes").json() == []
        assert client.get(path).status_code == client.get(photo).status_code == 404
        client.post("/auth/logout").raise_for_status()
        client.post("/auth/login", json=owner).raise_for_status()
        client.delete(photo).raise_for_status()
        assert client.get(photo).status_code == 404
        client.delete(path).raise_for_status()
        assert client.get("/recipes").json() == []


def test_translation_and_food_gate(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import MagicMock
    from fastapi.testclient import TestClient
    from backend.app.api.main import create_app
    from backend.app.api.cookbook import food_photo_allowed
    from backend.app.integrations import gemini

    monkeypatch.setattr(gemini, "credentials", lambda: {})
    monkeypatch.setattr(gemini, "available", lambda args: ["gemini-2.5-flash"])
    monkeypatch.setenv("ANDAAZ_MODEL", "auto")
    fake = MagicMock()
    monkeypatch.setattr(gemini.genai, "Client", fake)
    generate = fake.return_value.__enter__.return_value.models.generate_content
    generate.return_value = SimpleNamespace(text="FOOD")
    assert food_photo_allowed(b"mock")
    for reply in ("BLOCK", None, "FOOD or BLOCK"):
        generate.return_value = SimpleNamespace(text=reply)
        assert not food_photo_allowed(b"mock")

    origin = "http://127.0.0.1:5173"
    with TestClient(create_app(tmp_path / "translation.sqlite"), base_url=origin, headers={"Origin": origin}) as client:
        request = dict(language="en", lines=["4 ग्राम अदरक"])
        assert client.post("/recipes/translate", json=request).status_code == 401
        client.post("/auth/register", json=dict(name="cook123", password="cook-test-password-123")).raise_for_status()
        generate.return_value = SimpleNamespace(text='["4 g ginger"]')
        assert client.post("/recipes/translate", json=request).json() == ["4 g ginger"]
        generate.return_value = SimpleNamespace(text='["40 g ginger"]')
        assert client.post("/recipes/translate", json=request).status_code == 503
