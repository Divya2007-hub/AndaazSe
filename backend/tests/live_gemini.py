"""Manual Gemini verification. Uses two synthetic segments and a temporary database."""

from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4
import os
import sys

from fastapi.testclient import TestClient

from backend.app.api.main import create_workspace
from backend.app.integrations import gemini


def main():
    sys.stdout.reconfigure(encoding="utf8")
    os.environ["ANDAAZ_PROVIDER"] = "gemini"
    try:
        args = gemini.credentials()
    except RuntimeError:
        sys.exit("Gemini verification blocked: no backend API key")
    try:
        names = gemini.available(args)
        print("Available generateContent models", names)
        selected = gemini.select(
            names, os.getenv("ANDAAZ_MODEL", "gemini-3.1-flash-lite").strip()
        )
        print("Checking", selected)
    except Exception as exc:
        sys.exit("Model discovery failed: " + type(exc).__name__)
    with (
        TemporaryDirectory() as folder,
        TestClient(create_workspace(Path(folder) / "verify.sqlite")) as c,
    ):
        url = "/sessions/" + c.post("/sessions").raise_for_status().json()["session_id"]
        c.put(url + "/cloud", json={"text": True}).raise_for_status()
        for speech, intent in [
            ("I added 1 kg carrots.", "measurement"),
            ("Thodi si chini daal dena.", "pending"),
        ]:
            response = c.post(
                url + "/segments",
                json=dict(
                    id=str(uuid4()),
                    source="speech",
                    text=speech,
                    timestamp=datetime.now(UTC).isoformat(),
                ),
            ).raise_for_status()
            trace = c.get(url + "/cloud").json()["services"]["Strands"]
            print(trace, flush=True)
            provider = response.json()["proposals"][0]["provider"]
            if (
                provider
                != f"Strands Gemini · {selected} · reconstruct_recipe({intent})"
                or not all(
                    name in trace
                    for name in (
                        "similar_recipes",
                        "calculate_reference_average",
                        "resolve_pending",
                        "validate_recipe",
                    )
                )
            ):
                sys.exit("Expected Gemini inference and completed tool execution")
        c.post(
            url + "/complete", json={"transcript": "End recording"}
        ).raise_for_status()
        recipe = c.get(url + "/final").raise_for_status().json()
        if not recipe["reconciliation"].get("model"):
            sys.exit(
                "Whole-conversation inference unavailable. Deterministic fallback was used."
            )
        print("Whole conversation", recipe["reconciliation"]["model"])
        sugar = next(
            v for v in recipe["estimation"]["variables"] if v["ingredient"] == "sugar"
        )
        print(
            "Result",
            recipe["estimation"]["dish"],
            recipe["ingredients"][0]["quantity"],
            sugar["quantity"],
            sugar["status"],
            len(sugar["evidence"]),
        )
        if (
            recipe["ingredients"][0]["quantity"] != "1000"
            or sugar["quantity"] != "175"
            or sugar["status"] != "INFERRED"
            or not sugar["evidence"]
        ):
            sys.exit("Unexpected measurement or missing evidence")
        print("Verified Gemini inference, tools and deterministic amounts")


if __name__ == "__main__":
    main()
