"""Offline Gemini adapter tests. Responses at the Google transport boundary are simulated."""

from datetime import datetime, UTC
from uuid import uuid4
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from google.genai import types
from google.genai.models import AsyncModels

from backend.app.api.main import create_workspace
from backend.app.integrations import gemini


def test_discovery(monkeypatch):
    monkeypatch.setattr(gemini, "_cache", None)
    client = MagicMock()
    monkeypatch.setattr(gemini.genai, "Client", client)
    client.return_value.__enter__.return_value.models.list.return_value = [
        types.Model(
            name="models/gemini-9-flash", supported_actions=["generateContent"]
        ),
        types.Model(name="models/gemini-10-flash", supported_actions=["embedContent"]),
        types.Model(
            name="models/gemini-11-flash-preview", supported_actions=["generateContent"]
        ),
    ]
    names = gemini.available({"api_key": "test-only"})
    assert gemini.select(names, "auto") == "gemini-9-flash"
    assert (
        gemini.select(names, "models/gemini-11-flash-preview")
        == "gemini-11-flash-preview"
    )
    with pytest.raises(ValueError):
        gemini.select(names, "gemini-10-flash")


@pytest.mark.parametrize(
    "mode", ["tool", "missing_key", "no_consent", "unavailable", "no_tool", "error"]
)
def test_gemini(tmp_path, monkeypatch, mode):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "gemini")
    monkeypatch.setenv("ANDAAZ_MODEL", "auto")
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    if mode != "missing_key":
        monkeypatch.setenv("GEMINI_API_KEY", "private-test-value")
    discovery = MagicMock(
        return_value=[] if mode == "unavailable" else ["gemini-9-flash"]
    )
    monkeypatch.setattr(gemini, "available", discovery)
    calls = []

    async def stream(self, **request):
        calls.append(request)
        if mode == "error":
            raise RuntimeError("Unavailable")

        async def reply():
            part = (
                types.Part.from_text(text="No action")
                if mode == "no_tool"
                else types.Part.from_function_call(
                    name="reconstruct_recipe", args={"intent": "measurement"}
                )
            )
            yield types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(role="model", parts=[part]),
                        finish_reason="STOP",
                    )
                ]
            )

        return reply()

    monkeypatch.setattr(AsyncModels, "generate_content_stream", stream)
    with TestClient(create_workspace(tmp_path / "test.sqlite")) as c:
        url = "/sessions/" + c.post("/sessions").json()["session_id"]
        if mode != "no_consent":
            c.put(url + "/cloud", json={"text": True}).raise_for_status()
        response = c.post(
            url + "/segments",
            json=dict(
                id=str(uuid4()),
                text="I added 10 g sugar",
                timestamp=datetime.now(UTC).isoformat(),
                source="speech",
            ),
        ).raise_for_status()
        label = response.json()["proposals"][0]["provider"]
        status = c.get(url + "/cloud")
        assert "private-test-value" not in status.text + response.text
        assert c.get(url).json()["ingredients"][0]["quantity"] == "10"
        if mode == "tool":
            assert (
                label
                == "Strands Gemini · gemini-9-flash · reconstruct_recipe(measurement)"
            ), status.text
            assert "validate_recipe" in status.text
            assert calls[0]["model"] == "gemini-9-flash"
        else:
            assert label == "Local rules (fallback)"
        if mode in ("missing_key", "no_consent"):
            discovery.assert_not_called()
        assert len(calls) == int(mode in ("tool", "no_tool", "error"))
