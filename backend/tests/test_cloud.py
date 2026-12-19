"""Isolated SDK doubles only. No live credentials or AWS calls."""

from datetime import datetime, timezone
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.agents.cooking import CookingAgent
from backend.app.api.main import create_workspace as create_app
from backend.app.integrations.cloud import BUCKET, Cloud, OptIn
from backend.app.integrations.stream import TranscriptFilter
from backend.app.models.context import Request


@pytest.fixture
def ctx(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    app = create_app(tmp_path / "aws.sqlite")
    cloud = app.state.cloud
    stub = Mock()
    monkeypatch.setattr(cloud, "client", lambda name: stub)
    stub.generate_presigned_url.return_value = (
        f"https://{BUCKET}.s3.amazonaws.com/sample"
    )
    transport = Mock()
    transport.return_value.__enter__ = Mock(return_value=stub)
    transport.return_value.__exit__ = Mock(return_value=False)
    stub.put.return_value.status_code = 200
    monkeypatch.setattr("httpx.Client", transport)
    with TestClient(app) as c:
        sid = c.post("/sessions").json()["session_id"]
        yield c, cloud, stub, sid, "/sessions/" + sid


def segment(text="I added 10 g sugar"):
    return dict(
        id=str(uuid4()),
        timestamp=datetime.now(timezone.utc).isoformat(),
        text=text,
        source="typed",
    )


def test_default_local(ctx):
    c, cloud, stub, sid, url = ctx
    assert not any(c.get(url + "/cloud").json()["consent"].values())
    c.post(url + "/segments", json=segment()).raise_for_status()
    assert "9 local tools" in cloud.info(sid)["services"]["Strands"]
    assert not stub.mock_calls


def test_tools_bounded(ctx):
    c, cloud, stub, sid, url = ctx
    state = c.get(url).json()
    request = Request(segment_id=uuid4(), text="Stir", context=state["context"])
    agent = CookingAgent(cloud, sid, request, state, 2)
    with pytest.raises(RuntimeError, match="Tool limit"):
        agent.run()
    assert agent.calls == ["current_recipe", "similar_recipes"]
    assert len(agent.agents) == 6 and len(agent.roles) == 9


def test_validated_proposal(ctx, monkeypatch):
    c, cloud, stub, sid, url = ctx
    monkeypatch.setenv("ANDAAZ_PROVIDER", "ollama")
    monkeypatch.setattr(
        "backend.app.integrations.reasoning.infer",
        lambda req, preview, run, consent: (run("instruction"), "Simulated model"),
    )
    out = c.post(url + "/segments", json=segment("I added 10 g sugar")).json()
    assert out["proposals"][0]["provider"] == "Simulated model"
    assert c.get(url).json()["ingredients"][0]["quantity"] == "10"
    assert not stub.mock_calls


@pytest.mark.parametrize("failure", [ValueError, PermissionError, TimeoutError])
def test_fallback(ctx, monkeypatch, failure):
    c, cloud, stub, sid, url = ctx
    monkeypatch.setenv("ANDAAZ_PROVIDER", "ollama")
    mock = Mock(side_effect=failure)
    monkeypatch.setattr("backend.app.integrations.reasoning.infer", mock)
    out = c.post(url + "/segments", json=segment()).json()
    assert out["proposals"][0]["provider"] == "Local rules (fallback)"
    assert c.get(url).json()["ingredients"][0]["quantity"] == "10"
    assert mock.call_count == 1 and not stub.mock_calls


def test_remote_requires_consent(ctx, monkeypatch):
    c, cloud, stub, sid, url = ctx
    monkeypatch.setenv("ANDAAZ_PROVIDER", "ollama")
    monkeypatch.setenv("ANDAAZ_OLLAMA_HOST", "https://example.invalid")
    c.post(url + "/segments", json=segment()).raise_for_status()
    assert "PermissionError" in cloud.info(sid)["services"]["Strands"]


def test_persistent_limits(ctx):
    c, cloud, stub, sid, url = ctx
    cloud.limits["calls"] = 1
    cloud.reserve(sid, "calls")
    with pytest.raises(RuntimeError):
        cloud.reserve(sid, "calls")
    with pytest.raises(ValueError):
        cloud.reserve(sid, "invalid")
    assert Cloud(cloud.path).info(sid)["usage"]["calls"] == 1


def test_transcript_filter():
    f = TranscriptFilter()
    assert f.accept(dict(type="partial", id="1"))
    assert f.accept(dict(type="final", id="1"))
    assert not f.accept(dict(type="final", id="1"))


def test_audio_lifecycle(ctx, monkeypatch):
    c, cloud, stub, sid, url = ctx
    rid = str(uuid4())
    c.put(url + "/recordings/" + rid, json={"consent": True, "status": "active"})

    async def transport(lang, chunks, emit):
        assert lang == "hi-IN"
        async for chunk in chunks:
            assert len(chunk) == 3200
        await emit(dict(type="ended"))

    monkeypatch.setattr("backend.app.api.cloud.stream", transport)
    c.put(url + "/cloud", json={"audio": True})
    with c.websocket_connect(
        url + "/audio/" + rid + "?language=hi-IN",
        headers={"origin": "http://127.0.0.1:5173"},
    ) as ws:
        ws.send_bytes(bytes(3200))
        ws.send_text("finish")
        assert ws.receive_json()["type"] == "ended"
        ws.receive()
    assert cloud.info(sid)["usage"]["audio_bytes"] == 3200
    assert not cloud.active


def test_storage(ctx):
    c, cloud, stub, sid, url = ctx
    key = uuid4()
    with pytest.raises(PermissionError):
        cloud.upload(sid, key, "stamp", b"bytes")
    cloud.options[sid] = OptIn(storage=True)
    cloud.upload(sid, key, "stamp", b"bytes")
    assert stub.generate_presigned_url.call_args.kwargs["Params"]["Bucket"] == BUCKET
    assert not cloud.object_key(uuid4(), key)
    cloud.delete(sid, key)
    assert not cloud.object_key(sid, key)
    stub.delete_object.assert_called_once()


def test_refuse_non_audio(ctx):
    c, cloud, stub, sid, url = ctx
    assert c.put(url + "/cloud", json={"vision": True}).status_code == 422
    rid = str(uuid4())
    c.put(
        url + "/recordings/" + rid, json={"status": "active", "consent": True}
    ).raise_for_status()
    c.put(url + "/cloud", json={"storage": True}).raise_for_status()
    path = url + "/recordings/" + rid + "/audio"
    assert c.post(path, content=b"bad").status_code == 415
    c.post(
        path,
        content=bytes.fromhex("1a45dfa3") + b"test",
        headers={"Content-Type": "audio/webm"},
    ).raise_for_status()
    assert cloud.object_key(sid, rid)
    c.delete(url + "/recordings/" + rid).raise_for_status()
    assert not cloud.object_key(sid, rid)
    assert rid not in c.get(url + "/cloud").json()["recordings"]
    assert c.get(url).is_success


def test_audio_reconnect_limits(ctx, monkeypatch):
    c, cloud, _, sid, url = ctx
    rid = str(uuid4())
    c.put(url + "/recordings/" + rid, json={"consent": True, "status": "active"})
    c.put(url + "/cloud", json={"audio": True})
    path = url + "/audio/" + rid + "?language=en-IN"
    headers = {"origin": "http://127.0.0.1:5173"}

    async def transport(lang, chunks, emit):
        async for chunk in chunks:
            assert len(chunk) == 3200
        await emit(dict(type="ended"))

    monkeypatch.setattr("backend.app.api.cloud.stream", transport)
    cloud.limits["seconds"] = 0.2
    for _ in range(2):
        with c.websocket_connect(path, headers=headers) as ws:
            ws.send_text("ping")
            assert ws.receive_json()["type"] == "pong"
            ws.send_bytes(bytes(3200))
            ws.send_text("finish")
            assert ws.receive_json()["type"] == "ended"
            ws.receive()
    with c.websocket_connect(path, headers=headers) as ws:
        assert ws.receive_json()["code"] == "SessionLimit"
    assert cloud.info(sid)["usage"]["audio_bytes"] == 6400
    cloud.limits["seconds"] = 900
    monkeypatch.setenv("ANDAAZ_ENV", "production")
    monkeypatch.setenv("MONTHLY_STREAM_SECONDS", "0")
    with c.websocket_connect(path, headers=headers) as ws:
        assert ws.receive_json()["code"] == "RecordingLimit"
