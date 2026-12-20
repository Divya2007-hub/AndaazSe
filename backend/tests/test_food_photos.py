import io
import json
import sqlite3
from contextlib import closing

from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api.main import create_app
from backend.app.integrations import food_images


def test_photo_library():
    with closing(sqlite3.connect(food_images.CATALOG.as_uri() + "?mode=ro", uri=True)) as db:
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        assert not db.execute("SELECT photo FROM pictures EXCEPT SELECT photo FROM aliases").fetchall()
        for credit, data in db.execute("SELECT credit, webp FROM pictures"):
            meta = json.loads(credit)
            assert all(meta[key] for key in ("author", "source", "license", "licenseUrl"))
            with Image.open(io.BytesIO(data)) as image:
                assert image.format == "WEBP" and max(image.size) <= 720
                image.load()


def test_shared_photos_without_network(tmp_path, monkeypatch):
    def offline(*args, **kwargs):
        raise AssertionError("Unexpected network access")

    monkeypatch.setattr(food_images.httpx, "Client", offline)
    path = tmp_path / "community.sqlite"
    assert food_images.resolve(path, "white sauce pasta", True)["image"]
    assert food_images.bundled("coconut milk", False)["image"]
    with TestClient(create_app(path)) as client:
        def photo(name):
            res = client.get("/library/food-image", params={"name": name, "dish": True})
            res.raise_for_status()
            return res.json()

        assert photo("\u0907\u0921\u0932\u0940") == photo("Idli") != {}
        assert photo("unknown dish") == {}
