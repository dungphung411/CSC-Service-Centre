from unittest.mock import MagicMock, Mock

import pytest
from fastapi.testclient import TestClient

from app import main, operations as ops, workspace_api

BASE = "/api/v1/workspace"
HEADERS = {"Origin": "http://localhost:5173", "X-CSC-Request": "workspace"}


@pytest.fixture
def portal(monkeypatch):
    actor = {"role": "service", "email": "admin@example.test", "support_admin": True}
    monkeypatch.setenv("CSC_APP_ORIGIN", HEADERS["Origin"])
    monkeypatch.setattr(main, "initialize_workspace", lambda: None)
    monkeypatch.setitem(main.app.dependency_overrides, workspace_api.actor, lambda: actor)
    db = MagicMock()
    monkeypatch.setattr(ops.db, "connect", db)
    with TestClient(main.app, headers=HEADERS) as client:
        yield client, actor, db.return_value.__enter__.return_value.execute


def test_operations_permissions(portal):
    client, actor, execute = portal
    actor["support_admin"] = False
    assert client.get(BASE + "/users").status_code == 403
    assert client.post(BASE + "/users", json={}).status_code == 403
    actor["role"] = "customer"
    for path in ("/incidents", "/incidents/1", "/incidents/problems/acme", "/users"):
        assert client.get(BASE + path).status_code == 403
    assert client.post(BASE + "/incidents", json={}).status_code == 403
    execute.assert_not_called()


def test_user_creation(portal, monkeypatch):
    client, _, execute = portal
    monkeypatch.setattr(ops.db, "hash_password", lambda password: "digest")
    account = {"email": "Staff@example.test", "role": "service", "password": "test-password"}
    assert client.post(BASE + "/users", json={**account, "support_admin": True}).status_code == 422
    assert client.post(BASE + "/users", json=account).status_code == 201
    assert execute.call_args_list[0].args[1] == ("staff@example.test", "digest")
    account.update(role="customer", tenant="acme")
    execute.return_value.fetchall.return_value = [{"email": "existing@example.test"}]
    assert client.post(BASE + "/users", json=account).status_code == 409
    execute.return_value.fetchall.return_value = []
    assert client.post(BASE + "/users", json=account).status_code == 201
    assert execute.call_args.args[1] == ("staff@example.test", "digest", "acme")


def test_zabbix_import(portal, monkeypatch):
    client, _, execute = portal
    monkeypatch.setattr(ops, "configured", lambda tenant, user: Mock(group_id="42"))
    records = Mock(return_value=[{"eventid": "18", "severity": "5"}])
    monkeypatch.setattr(ops.zabbix, "records", records)
    execute.return_value.fetchone.return_value = {"id": 5}
    body = {"title": "Storage", "tenant": "acme", "severity": 2, "event": "18"}
    assert client.post(BASE + "/incidents", json=body).status_code == 201
    assert records.call_args.args[2]["groupids"] == ["42"]
    assert execute.call_args.args[1][1] == 5
    records.return_value = []
    assert client.post(BASE + "/incidents", json=body).status_code == 409


def test_incident_update(portal, monkeypatch):
    client, _, execute = portal
    monkeypatch.setattr(ops, "incident", lambda i: {"tenant": "acme", "ticket": None, "status": "New"})
    monkeypatch.setattr(ops.support, "configuration", lambda: {"mappings": {"acme": 10}})
    api = Mock()
    monkeypatch.setattr(ops.support, "client", lambda row: api)
    body = {"status": "Resolved", "revision": 1, "ticket": 12}
    url = BASE + "/incidents/5"
    assert client.put(url, json=body).status_code == 422
    body["note"] = "Fixed"
    api.call.return_value = {"id": 12, "organization_id": 20}
    assert client.put(url, json=body).status_code == 404
    api.call.return_value["organization_id"] = 10
    execute.return_value.fetchone.return_value = None
    assert client.put(url, json=body).status_code == 409
    execute.return_value.fetchone.return_value = {"id": 5}
    assert client.put(url, json=body).status_code == 200
