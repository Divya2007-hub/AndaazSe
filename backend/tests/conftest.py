"""Keep automated tests isolated from local and hosted inference."""

import pytest


@pytest.fixture(autouse=True)
def offline_provider(monkeypatch):
    monkeypatch.setenv("ANDAAZ_PROVIDER", "local")
