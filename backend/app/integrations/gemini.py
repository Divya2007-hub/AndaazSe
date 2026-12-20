"""Server-side Gemini selection. Never send transcript text during model discovery."""

import os
import re
import time
from hashlib import sha256
from threading import Lock

from google import genai
from strands.models.gemini import GeminiModel

_lock = Lock()
_cache = None


def credentials():
    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not key or not key.strip():
        raise RuntimeError("Gemini credentials unavailable")
    return dict(
        api_key=key.strip(),
        vertexai=False,
        http_options={"timeout": 25000, "retry_options": {"attempts": 1}},
    )


def available(client_args):
    global _cache
    identity = sha256(client_args["api_key"].encode()).digest()
    with _lock:
        if _cache and _cache[0] == identity and time.monotonic() < _cache[1]:
            return _cache[2]
        with genai.Client(**client_args) as client:
            names = tuple(
                sorted(
                    {
                        model.name.removeprefix("models/")
                        for model in client.models.list()
                        if model.name
                        and model.name.startswith("models/gemini-")
                        and "generateContent" in (model.supported_actions or [])
                    }
                )
            )
        _cache = identity, time.monotonic() + 1800, names
        return names


def select(names, configured):
    if configured and configured != "auto":
        name = configured.removeprefix("models/")
        if name not in names:
            raise ValueError("Configured Gemini model unavailable")
        return name
    # Prefer stable text Flash releases. Do not silently opt into preview or Pro.
    matches = [
        m
        for name in names
        if (m := re.fullmatch(r"gemini-(\d+)(?:\.(\d+))?-flash(-lite)?", name))
    ]
    if not matches:
        raise ValueError("Select an available model explicitly")
    return max(matches, key=lambda m: (int(m[1]), int(m[2] or 0), bool(m[3])))[0]


FLASH = "gemini-3.1-flash-lite"


def final_models():
    primary = os.getenv("ANDAAZ_FINAL_MODEL", FLASH).strip().removeprefix("models/")
    return tuple(dict.fromkeys((primary or FLASH, FLASH)))


def create(*, final=False, requested=None):
    args = credentials()
    name = select(
        available(args),
        (
            requested or final_models()[0]
            if final
            else os.getenv("ANDAAZ_MODEL", "gemini-3.1-flash-lite")
        ).strip(),
    )
    return GeminiModel(
        model_id=name,
        client_args=args,
        params={
            **({"thinking_config": {"thinking_level": "HIGH"}}
               if final and name in {"gemini-helium", "gemini-4-helium"} else {}),
            "max_output_tokens": 8192 if final else 1024,
            "tool_config": {
                "function_calling_config": {
                    "mode": "ANY",
                    "allowed_function_names": ["reconstruct_recipe"],
                }
            },
        },
    ), name
