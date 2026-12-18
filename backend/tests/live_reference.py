"""Run as a module to check real, opt-in cookbook retrieval. Uses a temporary database."""

from backend.app.api.main import create_app
from fastapi.testclient import TestClient
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

with TemporaryDirectory() as d, TestClient(create_app(Path(d) / "test.sqlite")) as c:

    def auth():
        c.post(
            "/auth/register", json=dict(name=uuid4().hex, password=uuid4().hex)
        ).raise_for_status()

    auth()
    b = "/sessions/" + c.post("/sessions").json()["session_id"]
    assert not any(
        r["dish"] == "Apple Carrot Soup" for r in c.get("/references").json()
    )
    for _ in range(2):
        r = c.put(
            b + "/dish", json={"name": "Apple Carrot Soup", "discover": True}
        ).raise_for_status()
    assert (
        len(
            [r for r in c.get("/references").json() if r["dish"] == "Apple Carrot Soup"]
        )
        == 1
    )
    for action, content in [
        (
            "add",
            dict(
                ingredient="apples",
                quantity=2,
                unit="piece",
                transcript="I added two apples",
            ),
        ),
        ("instruction", dict(transcript="Simmer until soft")),
    ]:
        c.post(b + "/events", json=dict(action=action, **content)).raise_for_status()
    r = c.post(b + "/complete", json=dict(transcript="Done")).raise_for_status().json()
    print(
        r["estimation"]["ledger"]["carrots"]["reference"]["mean"],
        r["estimation"]["ledger"]["water"]["reference"]["mean"],
    )
    print(r["estimation"]["ledger"]["carrots"]["reference"]["rows"])
    c.put(
        b.replace("sessions", "recipes"),
        json=dict(
            title="Apple Carrot Soup", category="Soup", version=len(r["history"])
        ),
    ).raise_for_status()
    auth()
    assert not any(
        r["dish"] == "Apple Carrot Soup" for r in c.get("/references").json()
    )
    print("live discovery, dedup, complete, save and account isolation passed")
