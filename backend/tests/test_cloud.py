"""Isolated SDK doubles only. No live credentials or AWS calls."""

from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import Mock
from uuid import uuid4

import pytest
from botocore.exceptions import ClientError, NoCredentialsError
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.agents.cooking import CookingAgent
from backend.app.api.main import create_app
from backend.app.integrations.cloud import BUCKET, Cloud, OptIn
from backend.app.integrations.stream import TranscriptFilter
from backend.app.models.context import Request
from backend.app.services.language import Local


@pytest.fixture
def ctx(tmp_path, monkeypatch):
    monkeypatch.setenv("BEDROCK_PAUSED", "0")
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
    app = create_app(tmp_path / "aws.sqlite")
    cloud = app.state.cloud
    stub = Mock()
    monkeypatch.setattr(cloud, "client", lambda name: stub)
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


def response(text):
    return dict(
        output={"message": {"content": [{"text": text}]}},
        usage={"inputTokens": 30, "outputTokens": 12},
    )


def test_default_local(ctx):
    c, cloud, stub, sid, url = ctx
    assert not any(c.get(url + "/cloud").json()["consent"].values())
    c.post(url + "/segments", json=segment()).raise_for_status()
    assert "8 local tools" in cloud.info(sid)["services"]["Strands"]
    assert not stub.mock_calls


def test_tools_bounded(ctx):
    c, cloud, stub, sid, url = ctx
    state = c.get(url).json()
    request = Request(segment_id=uuid4(), text="Stir", context=state["context"])
    agent = CookingAgent(cloud, sid, request, state, 2)
    with pytest.raises(RuntimeError, match="Tool limit"):
        agent.run()
    assert agent.calls == ["current_recipe", "similar_recipes"]
    assert len(agent.agent.tool_names) == 8


def test_validated_proposal(ctx):
    c, cloud, stub, sid, url = ctx
    data = segment()
    c.put(url + "/cloud", json={"text": True})
    state = c.get(url).json()
    extraction = Local().extract(
        Request(segment_id=data["id"], text=data["text"], context=state["context"])
    )
    stub.converse.return_value = response(extraction.model_dump_json())
    result = c.post(url + "/segments", json=data).json()
    assert result["proposals"][0]["review"] and not c.get(url).json()["ingredients"]
    assert cloud.info(sid)["usage"]["input_tokens"] == 30
    assert stub.converse.call_args.kwargs["modelId"] == "amazon.nova-lite-v1:0"


@pytest.mark.parametrize("failure", ["bad_json", "denied", "credentials"])
def test_fallback(ctx, failure):
    c, cloud, stub, sid, url = ctx
    c.put(url + "/cloud", json={"text": True})
    if failure == "denied":
        stub.converse.side_effect = ClientError(
            {
                "Error": {
                    "Code": "AccessDeniedException",
                    "Message": "account verification",
                }
            },
            "Converse",
        )
    elif failure == "credentials":
        stub.converse.side_effect = NoCredentialsError()
    else:
        stub.converse.return_value = response('{"events":[{"action":"drop"}]}')
    out = c.post(url + "/segments", json=segment()).json()
    assert out["proposals"][0]["provider"] == "Local rules (fallback)"
    assert c.get(url).json()["ingredients"][0]["quantity"] == "10"
    if failure == "denied":
        c.post(url + "/segments", json=segment("Stir"))
        assert cloud.blocked == "Verification pending"
    assert stub.converse.call_count == 1


def test_persistent_limits(ctx):
    c, cloud, stub, sid, url = ctx
    cloud.limits["calls"] = 1
    cloud.reserve(sid, "calls", True)
    with pytest.raises(RuntimeError):
        cloud.reserve(sid, "calls")
    with pytest.raises(RuntimeError):
        cloud.reserve(sid, "images", True)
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
    assert stub.put_object.call_args.kwargs["Bucket"] == BUCKET
    stub.get_object.return_value = dict(
        Body=BytesIO(b"bytes"), ContentType="image/jpeg"
    )
    assert cloud.retrieve(sid, key) == b"bytes"
    assert not cloud.object_key(uuid4(), key)
    cloud.delete(sid, key)
    assert not cloud.object_key(sid, key)
    stub.delete_object.assert_called_once()


def test_vision_context(ctx):
    c, cloud, stub, sid, url = ctx
    rid = str(uuid4())
    c.put(url + "/recordings/" + rid, json={"consent": True, "status": "active"})
    data = segment("carrots daal di")
    buf = BytesIO()
    Image.new("RGB", (40, 30)).save(buf, "JPEG")
    frame = c.post(
        url + "/frames/" + rid,
        content=buf.getvalue(),
        headers={"Content-Type": "image/jpeg"},
        params={"timestamp": data["timestamp"]},
    ).json()
    c.put(url + "/cloud", json={"vision": True})
    stub.converse.return_value = response(
        '{"ingredient":"carrots","description":"Two carrots","count":2,"uncertain":false}'
    )
    pid = c.post(url + "/segments", json=data).json()["proposals"][0]["id"]
    obs = cloud.info(sid)["observations"][0]
    assert (
        obs["frames"][0]["id"] == frame["id"]
        and obs["frames"][0]["timestamp"] == frame["timestamp"]
    )
    state = c.get(url).json()
    assert not state["ingredients"]
    assert state["estimation"]["estimates"][pid]["range"] == ["100", "144"]
    assert not stub.put_object.called
