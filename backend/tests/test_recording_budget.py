import pytest
from backend.app.integrations.recording_budget import RecordingLimit, recording_budget


def test_shared_budget(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_ENV", "production")
    monkeypatch.setenv("MONTHLY_STREAM_SECONDS", "927")
    a, b = tmp_path / "a.sqlite", tmp_path / "b.sqlite"
    with recording_budget(a, 900):
        with pytest.raises(RecordingLimit), recording_budget(b, 900):
            pass
    with recording_budget(b, 900):
        pass
    with pytest.raises(RecordingLimit), recording_budget(a, 900):
        pass


def test_failed_stream_charged_and_local_unaffected(tmp_path, monkeypatch):
    monkeypatch.setenv("ANDAAZ_ENV", "production")
    monkeypatch.setenv("MONTHLY_STREAM_SECONDS", "15")
    with pytest.raises(ValueError), recording_budget(tmp_path / "a", 1):
        raise ValueError()
    with pytest.raises(RecordingLimit), recording_budget(tmp_path / "a", 1):
        pass
    monkeypatch.delenv("ANDAAZ_ENV")
    with recording_budget(tmp_path / "a", 900):
        pass
