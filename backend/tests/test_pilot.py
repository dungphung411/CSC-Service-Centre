import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import main, pilot_api, pilot_zabbix


@pytest.fixture
def pilot_client(monkeypatch):
    monkeypatch.setenv("CSC_ENV", "development")
    monkeypatch.setenv("CSC_MODE", "pilot")
    monkeypatch.setenv("CSC_PILOT_ORIGIN", "http://localhost:5173")
    monkeypatch.setattr(main, "initialize_pilot", lambda: None)
    with TestClient(main.app) as client:
        yield client


def test_anonymous_and_cross_origin_are_rejected(pilot_client):
    assert pilot_client.get("/api/v1/pilot/monitoring/acme/hosts").status_code == 401
    result = pilot_client.post(
        "/api/v1/pilot/login",
        json={"email": "user@example.test", "password": "example-password", "portal": "service"},
        headers={"origin": "https://other.example", "x-csc-request": "pilot"},
    )
    assert result.status_code == 403


def test_customer_cannot_configure_or_view_another_tenant(pilot_client):
    main.app.dependency_overrides[pilot_api.actor] = lambda: {
        "email": "customer@example.test", "role": "customer", "tenant": "own-tenant",
    }
    try:
        assert pilot_client.get("/api/v1/pilot/tenants").status_code == 403
        assert pilot_client.get("/api/v1/pilot/monitoring/other-tenant/hosts").status_code == 404
        result = pilot_client.put(
            "/api/v1/pilot/connections",
            headers={"origin": "http://localhost:5173", "x-csc-request": "pilot"},
            json={"tenant": "own-tenant", "endpoint": "https://zabbix.test/api_jsonrpc.php",
                  "groupId": "17"},
        )
        assert result.status_code == 403
    finally:
        main.app.dependency_overrides.pop(pilot_api.actor)


def test_target_and_host_group_are_checked(monkeypatch):
    url = "https://zabbix.example.test/api_jsonrpc.php"
    monkeypatch.setenv("CSC_ZABBIX_ALLOWED_URL", url)
    monkeypatch.setenv("CSC_ZABBIX_TENANT_SLUG", "own-tenant")
    monkeypatch.setenv("CSC_ZABBIX_GROUP_ID", "17")
    assert pilot_zabbix.verify_target("own-tenant", url, "17") == url
    with pytest.raises(HTTPException) as error:
        pilot_zabbix.verify_target("own-tenant", url, "18")
    assert error.value.status_code == 403
    with pytest.raises(HTTPException) as error:
        pilot_zabbix.verify_target("own-tenant", "http://127.0.0.1/api_jsonrpc.php", "17")
    assert error.value.status_code == 400


def test_history_rejects_item_outside_selected_host(monkeypatch):
    monkeypatch.setattr(pilot_zabbix, "list_items", lambda *_: [])
    with pytest.raises(HTTPException) as error:
        pilot_zabbix.item_history("https://zabbix.test/api_jsonrpc.php", "17", "20", "30", 1)
    assert error.value.status_code == 404
