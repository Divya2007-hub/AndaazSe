from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.agents import whole_recipe as w
from backend.app.api.main import create_workspace
from backend.app.integrations import gemini
from backend.app.services.quantities import bind, usage


@pytest.fixture
def primary(monkeypatch):
    monkeypatch.setenv("ANDAAZ_FINAL_MODEL", "gemini-helium")
    monkeypatch.setattr(w, "helium", w.HeliumWindow())


@pytest.mark.parametrize("failure", [
    TimeoutError(), PermissionError(), RuntimeError("429 quota"), ConnectionError(),
    ValueError("Invalid tool response"), {}, {"model": "broken", "rows": "wrong"},
])
def test_failover(primary, failure, monkeypatch):
    ok = dict(model=gemini.FLASH, dish="Salad", rows=[{}], steps=[{}])
    mock = Mock(side_effect=[failure, ok])
    monkeypatch.setattr(w, "infer", mock)
    cloud = Mock()
    assert w.resolve(cloud, "session", []) == ok
    assert cloud.reserve.call_count == 2
    assert mock.call_args.kwargs == {"requested": gemini.FLASH}


def test_quota_and_concurrency(primary, monkeypatch):
    def inference(lines, requested=None):
        return dict(model=requested or "helium", dish=lines, rows=[{}], steps=[{}])
    monkeypatch.setattr(w, "infer", inference)
    def call(i):
        return w.resolve(Mock(), str(i), str(i))
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(call, range(10)))
    assert [r["dish"] for r in results] == list(map(str, range(10)))
    assert sum(r["model"] == gemini.FLASH for r in results) == 5
    clock = Mock(return_value=10000)
    monkeypatch.setattr(w, "time", Mock(monotonic=clock))
    guard = w.HeliumWindow()
    for _ in range(30):
        assert guard.claim()
        clock.return_value += 61
    assert not guard.claim()
    clock.return_value += 86400
    assert guard.claim()


def test_both_fail_and_retry_preserves_session(primary, monkeypatch, tmp_path):
    db = tmp_path / "qa.sqlite"
    with TestClient(create_workspace(db)) as c:
        sid = c.post("/sessions").json()["session_id"]
        base = "/sessions/" + sid
        lines = ["Make quinoa", "Add one cup of quinoa", "Add twice as much water as quinoa", "Simmer"]
        for line in lines:
            c.post(base+"/segments", json=dict(id=str(uuid4()), source="speech",
                   text=line, timestamp=datetime.now(UTC).isoformat())).raise_for_status()
        c.put(base+"/cloud", json={"text": True}).raise_for_status()
        monkeypatch.setenv("ANDAAZ_PROVIDER", "gemini")
        mock = Mock(side_effect=[RuntimeError("429"), TimeoutError()])
        monkeypatch.setattr(w, "infer", mock)
        def complete(_):
            return c.post(base+"/complete", json={"transcript":"done"}).raise_for_status().json()
        with ThreadPoolExecutor(max_workers=2) as pool:
            a, b = pool.map(complete, range(2))
        assert mock.call_count == 2
        assert a["complete"] and a["history"] == b["history"]
        assert a["estimation"]["batch"]["items"]
        assert not w.helium.claim()
    with TestClient(create_workspace(db)) as c:
        assert c.get(base+"/final").json()["complete"]
        assert [s["original"] for s in c.get(base+"/capture").json()["segments"]] == lines


@pytest.mark.parametrize("phrase,quantity,unit", [
    ("चुटकी भर", "1", "pinch"), ("chutki bhar", "1", "pinch"),
    ("आधी कटोरी", "0.5", "bowl"), ("मुट्ठी भर", "1", "handful"),
    ("two handfuls of", "2", "handful"), ("a pinch of", "1", "pinch"),
])
def test_informal(phrase, quantity, unit):
    assert bind(phrase+" mint", "mint") == dict(quantity=quantity, unit=unit)
    assert usage("आवश्यकतानुसार पानी") == "conditional"
