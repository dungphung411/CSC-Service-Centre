import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import main, workspace_api, zabbix


@pytest.fixture
def workspace_client(monkeypatch):
    monkeypatch.setenv("CSC_ENV", "development")
    monkeypatch.setenv("CSC_APP_ORIGIN", "http://localhost:5173")
    monkeypatch.setattr(main, "initialize_workspace", lambda: None)
    with TestClient(main.app) as client:
        yield client


def test_startup_recovers_after_database_timeout(monkeypatch):
    from unittest.mock import AsyncMock, Mock

    monkeypatch.setenv("CSC_ENV", "development")
    monkeypatch.setenv("CSC_APP_ORIGIN", "http://localhost:5173")
    initialize = Mock(side_effect=[main.psycopg.errors.ConnectionTimeout(), None])
    monkeypatch.setattr(main, "initialize_workspace", initialize)
    monkeypatch.setattr(main.asyncio, "sleep", AsyncMock())
    with TestClient(main.app):
        assert initialize.call_count == 2


def test_private_zabbix_endpoint_requires_http_consent():
    url = "http://10.0.0.5/zabbix/api_jsonrpc.php"
    with pytest.raises(HTTPException):
        zabbix.ui_target(url, "17", "fixture", False)
    assert zabbix.ui_target(url, "17", "fixture", True).endpoint == url
    for host in ("127.0.0.1", "169.254.169.254", "10.0.0.1:6379", "10.0.0.1@example.test"):
        with pytest.raises(HTTPException):
            zabbix.ui_target(f"https://{host}/api_jsonrpc.php", "17", "fixture", True)


def test_customer_cannot_discover_groups(workspace_client, monkeypatch):
    monkeypatch.setitem(main.app.dependency_overrides, workspace_api.actor,
                        lambda: {"role": "customer", "tenant": "own"})
    response = workspace_client.post(
        "/api/v1/workspace/connections/groups",
        headers={"origin": "http://localhost:5173", "x-csc-request": "workspace"},
        json={"tenant": "own", "endpoint": "https://10.0.0.5/api_jsonrpc.php", "token": "fixture"},
    )
    assert response.status_code == 403


def test_anonymous_and_cross_origin_are_rejected(workspace_client):
    assert workspace_client.get("/api/v1/workspace/monitoring/acme/hosts").status_code == 401
    result = workspace_client.post(
        "/api/v1/workspace/login",
        json={"email": "user@example.test", "password": "example-password", "portal": "service"},
        headers={"origin": "https://other.example", "x-csc-request": "workspace"},
    )
    assert result.status_code == 403


def test_customer_cannot_configure_or_view_another_tenant(workspace_client):
    main.app.dependency_overrides[workspace_api.actor] = lambda: {
        "email": "customer@example.test", "role": "customer", "tenant": "own-tenant",
    }
    try:
        assert workspace_client.get("/api/v1/workspace/tenants").status_code == 403
        assert workspace_client.post(
            "/api/v1/workspace/tenants",
            headers={"origin": "http://localhost:5173", "x-csc-request": "workspace"},
            json={"name": "Other", "slug": "other"},
        ).status_code == 403
        assert workspace_client.get("/api/v1/workspace/monitoring/other-tenant/hosts").status_code == 404
        result = workspace_client.put(
            "/api/v1/workspace/connections",
            headers={"origin": "http://localhost:5173", "x-csc-request": "workspace"},
            json={"tenant": "own-tenant", "endpoint": "https://zabbix.test/api_jsonrpc.php",
                  "groupId": "17"},
        )
        assert result.status_code == 403
    finally:
        main.app.dependency_overrides.pop(workspace_api.actor)


def test_target_and_host_group_are_checked(monkeypatch):
    url = "https://zabbix.example.test/api_jsonrpc.php"
    monkeypatch.setenv("CSC_ZABBIX_ALLOWED_URL", url)
    monkeypatch.setenv("CSC_ZABBIX_TENANT_SLUG", "own-tenant")
    monkeypatch.setenv("CSC_ZABBIX_GROUP_ID", "17")
    monkeypatch.delenv("CSC_ZABBIX_TARGETS", raising=False)
    monkeypatch.setenv("CSC_ZABBIX_API_TOKEN", "fixture-token")
    assert zabbix.verify_target("own-tenant", url, "17").endpoint == url
    with pytest.raises(HTTPException) as error:
        zabbix.verify_target("own-tenant", url, "18")
    assert error.value.status_code == 403
    with pytest.raises(HTTPException) as error:
        zabbix.verify_target("own-tenant", "http://127.0.0.1/api_jsonrpc.php", "17")
    assert error.value.status_code == 400


def test_history_rejects_item_outside_selected_host(monkeypatch):
    monkeypatch.setattr(zabbix, "list_items", lambda *_: [])
    with pytest.raises(HTTPException) as error:
        zabbix.item_history(zabbix.Target("https://zabbix.test/api_jsonrpc.php", "17", "fixture"), "20", "30", 1)
    assert error.value.status_code == 404


def test_multiple_targets_use_their_assigned_tokens(monkeypatch):
    url = "https://zabbix.example.test/api_jsonrpc.php"
    targets = {
        "customer-a": {"url": url, "group_id": "17", "token_key": "key-a"},
        "customer-b": {"url": url, "group_id": "42", "token_key": "key-b"},
    }
    import json

    monkeypatch.setenv("CSC_ZABBIX_TARGETS", json.dumps(targets))
    monkeypatch.setenv("CSC_ZABBIX_TOKENS", '{"key-a":"token-a","key-b":"token-b"}')
    assert zabbix.verify_target("customer-a", url, "17").token == "token-a"
    assert zabbix.verify_target("customer-b", url, "42").token == "token-b"
    with pytest.raises(HTTPException) as error:
        zabbix.verify_target("customer-a", url, "42")
    assert error.value.status_code == 403
    targets["customer-b"]["group_id"] = "17"
    monkeypatch.setenv("CSC_ZABBIX_TARGETS", json.dumps(targets))
    with pytest.raises(HTTPException) as error:
        zabbix.verify_target("customer-a", url, "17")
    assert error.value.status_code == 503


def test_cluster_dashboard_counts_unique_scoped_hosts(monkeypatch):
    target = object()
    monkeypatch.setattr(workspace_api, "configured", lambda tenant, user: target)
    monkeypatch.setattr(zabbix, "list_hosts", lambda source: [{"id": "2"}, {"id": "3"}])

    def items(source, method, params):
        assert source is target and method == "item.get"
        assert params["hostids"] == ["2", "3"]
        assert params["search"]["key_"] == "proxmox_ve.cluster."
        return [{"hostid": "2"}, {"hostid": "2"}, {"hostid": "9"}]

    monkeypatch.setattr(zabbix, "records", items)
    assert workspace_api.clusters("pilot", {}) == ["2"]
