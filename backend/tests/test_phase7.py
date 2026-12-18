from datetime import UTC, datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.app.api.main import create_app

ORIGIN = "http://127.0.0.1:5173"


def register(client, name="cook"):
    data = {"name": name, "password": str(uuid4())}
    response = client.post("/auth/register", json=data)
    assert response.status_code == 200
    assert "HttpOnly" in response.headers["set-cookie"]
    return data


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    with TestClient(create_app(tmp_path / "test.sqlite")) as c:
        yield c


def session(c):
    return "/sessions/" + c.post("/sessions").json()["session_id"]


def test_auth(client):
    c = client
    assert c.get("/recipes").status_code == 401
    assert (
        c.post("/auth/register", json={"name": "cook", "password": "abc"}).status_code
        == 422
    )
    body = register(c)
    old = c.cookies["andaaz"]
    c.post("/auth/logout")
    assert c.get("/sessions", headers={"cookie": "andaaz=" + old}).status_code == 401
    assert (
        c.post("/auth/login", json=dict(body, password=str(uuid4()))).status_code == 401
    )
    assert c.post("/auth/login", json=body).is_success
    assert c.cookies["andaaz"] != old


def test_isolation(client):
    c = client
    register(c)
    base = session(c)
    rid = str(uuid4())
    c.put(
        base + "/recordings/" + rid, json={"consent": True, "status": "active"}
    ).raise_for_status()
    c.put(base + "/settings", json={"profile": "Maa"}).raise_for_status()
    register(c, "second")
    assert c.get("/profiles").json() == []
    assert c.get("/sessions").json() == []
    for route in ("", "/capture", "/cloud", "/frames/" + rid, "/final"):
        assert c.get(base + route).status_code == 404
    assert c.delete(base + "/recordings/" + rid).status_code == 404
    assert c.post(base + "/private/" + rid + "/link").status_code == 404
    assert c.get(base.replace("sessions", "recipes")).status_code == 404
    for url in (base + "/ws", base + "/audio/" + rid + "?language=hi-IN"):
        with (
            pytest.raises(WebSocketDisconnect),
            c.websocket_connect(url, headers={"origin": ORIGIN}),
        ):
            pass


def test_profiles(client):
    c = client
    register(c)
    b = session(c)
    c.post("/profiles", json={"name": "Dadi"}).raise_for_status()
    c.put(b + "/settings", json={"profile": "Dadi"}).raise_for_status()
    add = c.post(
        b + "/events",
        json={
            "action": "add",
            "ingredient": "ghee",
            "quantity": 5,
            "unit": "g",
            "transcript": "ghee",
        },
    ).json()
    correction = c.patch(
        b + "/events/" + add["latest"], json={"quantity": 10, "transcript": "ten"}
    ).json()
    data = {"dish": "Halwa", "event": correction["latest"]}
    assert c.post(b + "/remember", json=data).status_code == 422
    c.post(b + "/remember", json=dict(data, confirmed=True)).raise_for_status()
    assert (
        c.patch(b + "/profile", json={"name": "Grandma"}).json()["estimation"][
            "preferences"
        ][0]["quantity"]
        == "10"
    )
    assert c.delete(b + "/profile").json()["estimation"]["preferences"] == []
    assert not c.get("/profiles").json()


def test_limits(client):
    c = client
    assert (
        c.get("/health", headers={"Origin": "https://untrusted.example"}).status_code
        == 403
    )
    assert c.post("/auth/login", content="a" * 8200).status_code == 413
    for _ in range(10):
        response = c.post("/auth/login", json={})
    assert response.status_code == 429


def test_halwa(client):
    c = client
    register(c)
    b = session(c)

    def say(text):
        return (
            c.post(
                b + "/segments",
                json={
                    "id": str(uuid4()),
                    "source": "typed",
                    "text": text,
                    "timestamp": datetime.now(UTC).isoformat(),
                },
            )
            .raise_for_status()
            .json()
        )

    def add(name, q, unit="g", estimated=False):
        return (
            c.post(
                b + "/events",
                json={
                    "action": "add",
                    "transcript": f"Add {name}",
                    "quantity": q,
                    "ingredient": name,
                    "unit": unit,
                    "estimated": estimated,
                },
            )
            .raise_for_status()
            .json()["latest"]
        )

    add("carrots", 1, "kg")
    pid = say("Thodi si cheeni daal di.")["proposals"][0]["id"]
    assert "quantity" not in c.get(b).json()["estimation"]["estimates"][pid]
    c.post(
        b + "/proposals/" + pid, json={"estimated": True, "quantity": 180, "unit": "g"}
    ).raise_for_status()
    add("carrots", 200)
    add("sugar", 30)
    add("milk", 1, "litre")
    add("ghee", 20)
    target = add("ghee", 12)
    c.patch(
        b + "/events/" + target, json={"quantity": 10, "transcript": "actually ten"}
    ).raise_for_status()
    for action, text in [
        ("instruction", "Stir on low heat until thick"),
        ("cue", "Glossy edges"),
    ]:
        c.post(
            b + "/events", json={"action": action, "transcript": text}
        ).raise_for_status()
    assert say("Ready to serve")["proposal"]["kind"] == "completion"
    c.post(b + "/complete", json={"transcript": "Done"}).raise_for_status()
    result = c.get(b + "/final").json()
    assert {
        r["ingredient"]: (r["quantity"], r["unit"], r["estimated"])
        for r in result["ingredients"]
    } == {
        "carrots": ("1200", "g", False),
        "sugar": ("210", "g", True),
        "milk": ("1000", "ml", False),
        "ghee": ("30", "g", False),
    }
    url = b.replace("sessions", "recipes")
    saved = (
        c.put(
            url,
            json={
                "title": "Gajar Ka Halwa",
                "family": "Dadi",
                "category": "Sweet",
                "version": len(result["history"]),
            },
        )
        .raise_for_status()
        .json()
    )
    assert saved["ingredients"] == result["ingredients"]
    timeline = saved["reconciliation"]["timeline"]
    assert {"estimate", "typed", "correct", "cue", "complete", "instruction"} <= {
        r["kind"] for r in timeline
    }
    assert [r["timestamp"] for r in timeline] == sorted(
        r["timestamp"] for r in timeline
    )
    assert (
        saved["reconciliation"]["method"][-2]["text"] == "Stir on low heat until thick"
    )
    register(c, "another")
    assert c.get(url).status_code == 404 and c.get("/recipes").json() == []


def test_revoke_socket(client):
    c = client
    register(c)
    b = session(c)
    with c.websocket_connect(b + "/ws", headers={"origin": ORIGIN}) as ws:
        assert ws.receive_json()["session_id"] in b
        c.post("/auth/logout")
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()


def test_expiry(client, monkeypatch):
    monkeypatch.setattr("backend.app.api.accounts.TTL", -1)
    register(client)
    assert client.get("/profiles").status_code == 401


def test_recording_cleanup(client):
    register(client)
    b = session(client)
    rid = str(uuid4())
    url = b + "/recordings/" + rid
    client.put(url, json={"consent": True, "status": "active"}).raise_for_status()
    stamp=datetime.now(UTC).isoformat()
    client.post(
        b + "/segments",
        json={
            "id": str(uuid4()),
            "source": "typed",
            "text": "Ek kilo gajar daal di",
            "timestamp": stamp,
        },
    ).raise_for_status()
    result = (
        client.post(b + "/complete", json={"transcript": "Done"})
        .raise_for_status()
        .json()
    )
    assert result["reconciliation"]["timeline"]
    client.delete(url).raise_for_status()
    assert client.get(b + "/capture").json()["recordings"] == []


def test_production(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_ENV", "production")
    origin = "https://kitchen.example"
    monkeypatch.setenv("APP_ORIGIN", origin)
    with TestClient(create_app(tmp_path / "prod.sqlite"), base_url=origin) as c:
        creds = {"name": "Cook", "password": str(uuid4())}
        assert c.post("/auth/register", json=creds).status_code == 403
        c.headers["origin"] = origin
        response = c.post("/auth/register", json=creds)
        assert (
            "__Host-andaaz=" in response.headers["set-cookie"]
            and "Secure" in response.headers["set-cookie"]
        )
        assert c.get("/sessions").json() == []
        with (
            pytest.raises(WebSocketDisconnect),
            c.websocket_connect(
                session(c) + "/ws", headers={"origin": "https://other.example"}
            ),
        ):
            pass
