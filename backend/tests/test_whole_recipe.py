"""Full-recording regression. No remote calls in automated tests."""

from datetime import UTC, datetime
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app.agents import whole_recipe
from backend.app.api.main import create_workspace
from backend.tests.test_batch import session

RICE = [
    "अब हम चाव अब हम चावल बनाएंगे",
    "जिसमें एक कप चावल डालेंगे।",
    "और दो ग्लास पानी डालेंगे।",
    "और गैस पर चढ़ा के",
    "कुकर बंद कर देना है जब तीन सीटी लगने के बाद",
    "चावल की कुकर की ढक्कन खोलनी है",
]


def test_pressure_rice_local_replay(tmp_path):
    with TestClient(create_workspace(tmp_path / "rice.db")) as client:
        _, state = session(client, RICE)
        e = state["estimation"]
        assert e["dish"] == "Pressure-Cooked Rice"
        assert [(x["quantity"], x["unit"]) for x in e["batch"]["items"]] == [
            ("1", "cup"),
            ("2", "glasses"),
        ]
        assert e["ledger"]["water"]["reference"]["mean"] == "480"
        assert "480 ml" in e["batch"]["items"][1]["note"]
        assert not any(i["ingredient"] == "moong dal" for i in e["batch"]["optional"])
        method = state["reconciliation"]["method"]
        assert any("तीन सीटी" in m["text"] for m in method)
        assert any("depressurized" in m["text"] for m in method)


def test_explicit_dish_and_scaling(tmp_path):
    with TestClient(create_workspace(tmp_path / "other.db")) as client:
        _, s = session(
            client,
            [
                "We are making pressure cooker rice",
                "Take two cups of rice",
                "Add some water",
                "Cook for 3 whistles on low heat",
            ],
        )
        assert s["estimation"]["dish"] == "Pressure-Cooked Rice"
        assert s["estimation"]["ledger"]["water"]["reference"]["mean"] == "960"
        _, other = session(
            client,
            [
                "We are making khichdi",
                "I added 100 g rice",
                "I added 50 g moong dal",
                "Cook in the pressure cooker for two whistles",
            ],
        )
        assert other["estimation"]["dish"] == "Khichdi"


def test_assembly_consent_cache_and_save(tmp_path, monkeypatch):
    db = tmp_path / "model.db"
    calls = []

    def analyze(lines):
        calls.append(lines)
        return {
            "model": "offline-test",
            "dish": "Khichdi",
            "rows": [],
            "steps": [
                {"id": str(uuid4()), "segment": lines[n][0], "text": text}
                for n, text in [
                    (1, "Put rice in the cooker."),
                    (2, "Add water."),
                    (3, "Place on the stove.|"),
                    (4, "Close the lid."),
                    (4, "Cook for 3 whistles."),
                    (5, "Open the lid."),
                ]
            ],
        }

    monkeypatch.setattr(whole_recipe, "infer", analyze)
    with TestClient(create_workspace(db)) as c:
        b = "/sessions/" + c.post("/sessions").json()["session_id"]
        for text in RICE:
            c.post(
                b + "/segments",
                json={
                    "id": str(uuid4()),
                    "text": text,
                    "source": "speech",
                    "timestamp": datetime.now(UTC).isoformat(),
                },
            ).raise_for_status()
        monkeypatch.setenv("ANDAAZ_PROVIDER", "ollama")
        whole_recipe.prepare(c.app.state.cloud, b.split("/")[-1])
        assert not calls
        c.put(b + "/cloud", json={"text": True}).raise_for_status()
        s = (
            c.post(b + "/complete", json={"transcript": "done"})
            .raise_for_status()
            .json()
        )
        assert s["estimation"]["dish"] == "Pressure-Cooked Rice"
        assert len(s["reconciliation"]["method"]) == 6
        assert all("|" not in item["text"] for item in s["reconciliation"]["method"])
        assert s["reconciliation"]["model"] == "offline-test"
        assert [x[1] for x in calls[0]] == RICE
        saved = (
            c.put(
                b.replace("sessions", "recipes"),
                json={"title": s["estimation"]["dish"], "version": len(s["history"])},
            )
            .raise_for_status()
            .json()
        )
        assert saved["reconciliation"]["method"] == s["reconciliation"]["method"]
    with TestClient(create_workspace(db)) as c:
        assert c.get(b + "/final").json()["reconciliation"]["model"] == "offline-test"
        assert len(calls) == 1
