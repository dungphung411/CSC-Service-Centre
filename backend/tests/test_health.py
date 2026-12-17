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


@pytest.mark.parametrize(("origin", "allow_lan", "accepted"), [
    ("http://192.168.10.20:5173", "1", True),
    ("http://192.168.10.20:5173", "0", False),
    ("http://8.8.8.8:5173", "1", False),
    ("http://dev.example.test:5173", "1", False),
    ("https://dev.example.test", "0", True),
])
def test_dev_origin_policy(monkeypatch, origin, allow_lan, accepted):
    monkeypatch.setenv("CSC_ENV", "development")
    monkeypatch.setenv("CSC_APP_ORIGIN", origin)
    monkeypatch.setenv("CSC_DEV_ALLOW_LAN_HTTP", allow_lan)
    monkeypatch.setattr(main, "initialize_workspace", lambda: None)
    if accepted:
        with TestClient(main.app) as client:
            assert client.get("/health/live").status_code == 200
    else:
        with pytest.raises(RuntimeError, match="Set CSC_APP_ORIGIN"), TestClient(main.app):
            pass


@pytest.mark.parametrize("override", [
    {}, {"CSC_DB_NAME": "csc"}, {"CSC_DB_USER": "csc"}, {"CSC_DB_PASSWORD": ""},
    {"CSC_REDIS_URL": "redis://dev:6379/0"}, {"CSC_APP_ORIGIN": "http://localhost"},
])
def test_beta_startup(monkeypatch, override):
    settings = dict(CSC_ENV="beta", CSC_APP_ORIGIN="https://portal.example.test",
                    CSC_DB_NAME="csc_prod", CSC_DB_USER="csc_prod", CSC_DB_HOST="db.test",
                    CSC_DB_PASSWORD="fixture", CSC_REDIS_URL="rediss://beta:fixture@cache.test/0")
    for key, value in (settings | override).items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("CSC_DEV_ALLOW_LAN_HTTP", raising=False)
    initialized = []
    monkeypatch.setattr(main, "initialize_workspace", lambda: initialized.append(True))
    if override:
        with pytest.raises(RuntimeError), TestClient(main.app):
            pass
        assert not initialized
    else:
        with TestClient(main.app) as client:
            assert client.get("/api/v1/info").json()["mode"] == "beta"
        assert initialized == [True]
