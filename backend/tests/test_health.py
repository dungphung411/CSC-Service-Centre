import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("CSC_ENV", "development")
    monkeypatch.setattr(main, "initialize_workspace", lambda: None)
    with TestClient(main.app) as test_client:
        yield test_client


def test_live_and_info(client):
    assert client.get("/health/live").json() == {"status": "ok"}
    assert client.get("/api/v1/info").json()["mode"] == "development"


@pytest.mark.parametrize(("redis_ready", "expected"), [(True, 200), (False, 503)])
def test_readiness(client, monkeypatch, redis_ready, expected):
    monkeypatch.setattr(main, "postgres_is_ready", lambda: True)
    monkeypatch.setattr(main, "redis_is_ready", lambda: redis_ready)
    response = client.get("/health/ready")
    assert response.status_code == expected
    assert response.json()["checks"] == {"postgres": True, "redis": redis_ready}


def test_production_startup_rejected(monkeypatch):
    monkeypatch.setenv("CSC_ENV", "production")
    monkeypatch.setattr(main, "initialize_workspace", lambda: None)
    with pytest.raises(RuntimeError, match="CSC workspace currently requires"), TestClient(main.app):
        pass
