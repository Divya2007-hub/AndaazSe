"""Manual local inference verification. Requires an installed Ollama model and no AWS access."""

import os
import sys
import tempfile
from pathlib import Path
from datetime import datetime, UTC
from uuid import uuid4
from fastapi.testclient import TestClient


def main():
    from backend.app.api.main import create_workspace

    sys.stdout.reconfigure(encoding="utf8")
    os.environ.update(
        ANDAAZ_PROVIDER="ollama", ANDAAZ_OLLAMA_HOST="http://127.0.0.1:11434"
    )
    os.environ.pop("ANDAAZ_OLLAMA_KEY", None)
    with (
        tempfile.TemporaryDirectory() as folder,
        TestClient(create_workspace(Path(folder) / "test.sqlite")) as c,
    ):
        url = "/sessions/" + c.post("/sessions").json()["session_id"]
        checks = []
        for speech, intent in [
            ("I added 1 kg carrots.", "measurement"),
            ("Thodi si chini daal dena.", "pending"),
            ("धीमी आंच पर पकाना।", "instruction"),
            ("ધીમા તાપે શેકો", "instruction"),
            ("Fold gently with a spatula.", "instruction"),
        ]:
            row = (
                c.post(
                    url + "/segments",
                    json=dict(
                        id=str(uuid4()),
                        source="speech",
                        text=speech,
                        timestamp=datetime.now(UTC).isoformat(),
                    ),
                )
                .raise_for_status()
                .json()
            )
            trace = c.get(url + "/cloud").json()["services"]["Strands"]
            print(speech, trace, flush=True)
            proposal = row["proposals"][0]
            checks.append(
                proposal["provider"].startswith("Strands Ollama")
                and all(
                    tool in trace
                    for tool in [
                        "reconstruct_recipe(" + intent + ")",
                        "similar_recipes",
                        "calculate_reference_average",
                        "resolve_pending",
                        "validate_recipe",
                    ]
                )
            )
            if speech.startswith("Fold"):
                assert proposal["review"] and proposal["action"] == "instruction"
                print(proposal["action"], proposal["summary"])
        c.post(
            url + "/complete", json={"transcript": "End recording"}
        ).raise_for_status()
        final = c.get(url + "/final").raise_for_status().json()
        assert final["ingredients"][0]["quantity"] == "1000"
        sugar = next(
            x for x in final["estimation"]["variables"] if x["ingredient"] == "sugar"
        )
        assert (
            sugar["status"] == "INFERRED"
            and sugar["quantity"] == "175"
            and sugar["evidence"]
        )
        print(
            "Inferred sugar",
            sugar["quantity"],
            sugar["unit"],
            sugar["evidence"],
            "assembled steps",
            len(final["reconciliation"]["method"]),
        )
        assert all(checks), checks


if __name__ == "__main__":
    main()
