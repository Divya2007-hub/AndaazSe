from io import BytesIO
from uuid import uuid4
from urllib.parse import urlparse, parse_qs

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.api.main import create_app, create_workspace
from backend.app.api import social
from backend.app.services.final import spoken_overview
from backend.tests.test_batch import session


def test_noodle_reference_and_edits(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    with TestClient(create_workspace(tmp_path / "test.db")) as c:
        for line in [
            "Add water to 100 grams of Maggi.",
            "Add 100 g Maggi and some water",
        ]:
            sid, s = session(
                c, [line, "Mix together and simmer on low heat for two minutes."]
            )
            items = s["estimation"]["batch"]["items"]
            water = next(i for i in items if i["ingredient"] == "water")
            assert water["estimated"] and water["quantity"] == "300"
            assert "Stir Fry" not in s["estimation"]["dish"]
            assert "low heat" in str(s["reconciliation"]["method"])
        version = len(s["history"])
        path = "/recipes/" + sid
        for decision in ("rejected", "accepted", "edited"):
            change = dict(
                original="water",
                ingredient="water",
                decision=decision,
                quantity="300",
                unit="ml",
            )
            if decision == "edited":
                change.update(
                    ingredient="warm water",
                    quantity="2",
                    unit="bowl",
                    utensil="Small katori",
                    capacity="150",
                )
            data = (
                c.put(
                    path,
                    json=dict(
                        title="Noodles",
                        version=version,
                        changes={str(items.index(water)): change},
                        directions=["Stir gently", "Cover and rest"],
                    ),
                )
                .raise_for_status()
                .json()
            )
            row = data["estimation"]["batch"]["items"][items.index(water)]
            assert not row["estimated"]
            assert (
                row["quantity"]
                == {"rejected": None, "accepted": "300", "edited": "2"}[decision]
            )
            assert c.get(path).json()["instructions"] == [
                "Stir gently",
                "Cover and rest",
            ]
            assert data["reconciliation"]["timeline"] == s["reconciliation"]["timeline"]
        _, explicit = session(c, ["Add 100 grams Maggi", "Add 180 ml water"])
        water = next(
            i
            for i in explicit["estimation"]["batch"]["items"]
            if i["ingredient"] == "water"
        )
        assert water["quantity"] == "180" and not water["estimated"]


def test_metadata():
    info = spoken_overview(
        [
            "Serves 4.",
            "Wash the rice.",
            "Cooking time 20 minutes.",
            "Tip: cover after cooking.",
        ]
    )
    assert info == dict(
        servings=4,
        preparation="Wash the rice",
        duration="20 minutes",
        tips="Tip: cover after cooking",
    )


def test_private_images_and_deletion(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.app.api.cookbook.food_photo_allowed", lambda data: True)
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    app = create_app(tmp_path / "test.db")
    with TestClient(app) as a, TestClient(app) as b:
        for c in [a, b]:
            c.post(
                "/auth/register", json=dict(name=uuid4().hex, password=uuid4().hex)
            ).raise_for_status()
        sid, s = session(a, ["Add 100 g rice", "Boil until soft"])
        recipe = "/recipes/" + sid
        a.put(
            recipe, json=dict(title="Rice", version=len(s["history"]))
        ).raise_for_status()
        rec = (
            "/sessions/"
            + sid
            + "/recordings/"
            + a.get("/sessions/" + sid + "/capture").json()["recordings"][0]["id"]
        )
        out = BytesIO()
        Image.new("RGB", (50, 50), "orange").save(out, format="PNG")
        ingredient = recipe + "/photos/i0"
        assert a.put(ingredient, content=out.getvalue()).status_code == 422
        assert a.get(ingredient).status_code == 404
        path = recipe + "/photos/cover"
        assert a.put(path, content=b"invalid").status_code == 422
        a.put(path, content=out.getvalue()).raise_for_status()
        assert Image.open(BytesIO(a.get(path).content)).format == "WEBP"
        assert b.put(path, content=out.getvalue()).status_code == 404
        assert b.get(path).status_code == 404
        assert b.delete(path).status_code == 404
        assert b.delete(recipe).status_code == 404
        assert b.delete(rec).status_code == 404
        assert a.delete(rec).is_success
        assert a.delete(recipe).is_success
        assert a.get(recipe + "/photos/cover").status_code == 404


def test_duration_validation(tmp_path):
    with TestClient(create_workspace(tmp_path / "limits.db")) as c:
        sid = c.post("/sessions").json()["session_id"]
        url = f"/sessions/{sid}/recordings/{uuid4()}"
        for status, seconds in (
            ("active", 0),
            ("paused", 12),
            ("active", 12),
            ("finished", 901),
            ("finished", 900),
        ):
            res = c.put(
                url, json=dict(status=status, consent=True, active_seconds=seconds)
            )
            assert res.status_code == (422 if seconds > 900 else 200)


@pytest.mark.parametrize("provider", ["github", "google", "microsoft"])
def test_provider_flow_with_mock_exchange(tmp_path, monkeypatch, provider):
    for suffix in ("_CLIENT_ID", "_CLIENT_SECRET"):
        monkeypatch.setenv(provider.upper() + suffix, "fixture")
    with TestClient(create_app(tmp_path / "auth.db"), follow_redirects=False) as c:
        start = "/auth/social/" + provider
        assert provider in c.get("/auth/providers").json()
        params = parse_qs(urlparse(c.get(start).headers["location"]).query)
        assert params["code_challenge_method"] == ["S256"]
        callback = start + "/callback"
        assert (
            "failed"
            in c.get(callback, params=dict(state="bad", code="x")).headers["location"]
        )

        if provider == "google":
            import jwt, time
            from types import SimpleNamespace
            from cryptography.hazmat.primitives.asymmetric import rsa

            key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
            monkeypatch.setattr(
                social.GOOGLE_KEYS,
                "get_signing_key_from_jwt",
                lambda _: SimpleNamespace(key=key.public_key()),
            )
            token = jwt.encode(
                dict(
                    iss="https://accounts.google.com",
                    sub="example",
                    name="  Meera   Rao  ",
                    aud="fixture",
                    exp=int(time.time()) + 120,
                    iat=int(time.time()),
                    nonce=params["nonce"][0],
                ),
                key,
                algorithm="RS256",
            )

        class Remote:
            def __init__(self, **kw):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def post(self, url, **kw):
                assert kw["data"]["code_verifier"]
                return self

            def get(self, *args, **kw):
                return self

            def raise_for_status(self):
                return self

            def json(self):
                if provider == "google":
                    return {"id_token": token}
                return {"access_token": "stub", "sub": "example", "id": 1}

        monkeypatch.setattr(social.httpx, "Client", Remote)
        args = dict(state=params["state"][0], code="x")
        assert "signin=ok" in c.get(callback, params=args).headers["location"]
        expected = "Meera Rao" if provider == "google" else "Home cook"
        assert c.get("/auth/me").json()["name"] == expected
        assert "failed" in c.get(callback, params=args).headers["location"]
