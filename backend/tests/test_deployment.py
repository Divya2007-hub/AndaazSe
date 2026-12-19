import time
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from backend.app.api import social
from backend.app.api.main import create_app
from backend.app.integrations.cloud import allowed_identity


def test_role_boundary(monkeypatch):
    monkeypatch.setenv("ANDAAZ_ENV", "production")
    monkeypatch.setenv(
        "ANDAAZ_AWS_ROLE_ARN", "arn:aws:iam::123456789012:role/service/Cook"
    )
    assert allowed_identity("arn:aws:sts::123456789012:assumed-role/Cook/worker")
    for value in (
        "arn:aws:sts::123456789012:assumed-role/CookOther/worker",
        "arn:aws:sts::000000000000:assumed-role/Cook/worker",
        "arn:aws:iam::123456789012:user/Cook",
    ):
        assert not allowed_identity(value)


def test_google_claims(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setattr(
        social.GOOGLE_KEYS,
        "get_signing_key_from_jwt",
        lambda _: SimpleNamespace(key=key.public_key()),
    )
    now = int(time.time())
    claims = dict(
        iss="accounts.google.com",
        aud="client",
        sub="user",
        iat=now,
        exp=now + 60,
        nonce="expected",
    )
    for diff in [
        dict(iss="untrusted"),
        dict(aud="other"),
        dict(nonce="wrong"),
        dict(exp=now - 1),
        dict(azp="other"),
    ]:
        with pytest.raises((jwt.PyJWTError, ValueError)):
            social.google_profile(
                jwt.encode({**claims, **diff}, key, algorithm="RS256"),
                "client",
                "expected",
            )


@pytest.mark.parametrize(
    "origin",
    ["http://localhost:5173", "http://127.0.0.1:5173", "https://kitchen.example"],
)
def test_origin_and_ownership(tmp_path, monkeypatch, origin):
    path = tmp_path / "users.sqlite"
    if origin.startswith("https"):
        monkeypatch.setenv("ANDAAZ_ENV", "production")
        monkeypatch.setenv("APP_ORIGIN", origin)
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fixture")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "private-fixture")
    app = create_app(path)
    who = "one"
    display = None
    monkeypatch.setattr(social, "google_profile", lambda *args: {"sub": who, "name": display})

    class Tokens:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def post(self, url, **kw):
            assert kw["data"]["redirect_uri"] == origin + callback
            return self

        def raise_for_status(self):
            return self

        def json(self):
            return {"id_token": "fixture"}

    monkeypatch.setattr(social.httpx, "Client", Tokens)
    start = "/auth/social/google"
    callback = "/api" + start + "/callback"
    with TestClient(
        app, base_url=origin, follow_redirects=False, headers={"Origin": origin}
    ) as c:

        def login():
            url = c.get(
                start,
                params={"local": "127." not in origin, "destination": "/cookbook"},
            ).headers["location"]
            params = parse_qs(urlsplit(url).query)
            assert (
                params["redirect_uri"] == [origin + callback]
                and "private-fixture" not in url
            )
            response = c.get(
                start + "/callback",
                params={"state": params["state"][0], "code": "fixture"},
            )
            assert response.headers["location"] == origin + "/cookbook?signin=ok"
            if origin.startswith("https"):
                assert (
                    "__Host-andaaz=" in response.headers["set-cookie"]
                    and "Secure" in response.headers["set-cookie"]
                )

        assert c.patch("/auth/me", json={"name": "Guest"}).status_code == 401
        account = dict(name="cook@example.org", password=str(uuid4()))
        c.post("/auth/register", json=account).raise_for_status()
        assert c.get("/auth/me").json()["name"] == account["name"]
        for invalid in ["  ", "x" * 81, None]:
            assert c.patch("/auth/me", json={"name": invalid}).status_code == 422
        c.patch("/auth/me", json={"name": "  Mira   Rao "}).raise_for_status()
        password_session = c.post("/sessions").json()["session_id"]
        login()
        assert c.get("/sessions/" + password_session).status_code == 404
        assert c.get("/auth/me").json()["name"] == "Home cook"
        display = "Meera"
        first = c.post("/sessions").json()["session_id"]
        who = "two"
        login()
        assert c.get("/sessions/" + first).status_code == 404
        who = "one"
        login()
        assert c.get("/auth/me").json()["name"] == "Meera"
        c.patch("/auth/me", json={"name": "Divya"}).raise_for_status()
        c.post("/auth/logout").raise_for_status()
        login()
        assert c.get("/auth/me").json()["name"] == "Divya"
        assert c.get("/sessions/" + first).is_success
        c.post("/auth/logout").raise_for_status()
        assert c.get("/sessions").status_code == 401
        c.post("/auth/login", json=account).raise_for_status()
        assert c.get("/auth/me").json()["name"] == "Mira Rao"
        assert c.get("/sessions/" + password_session).is_success
