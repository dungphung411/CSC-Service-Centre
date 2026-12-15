from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app import main, support, workspace_api

BASE = "/api/v1/workspace/support"
HEADERS = {"Origin": "http://localhost:5173", "X-CSC-Request": "workspace"}


@pytest.fixture
def portal(monkeypatch):
    user = {"role": "customer", "tenant": "acme", "email": "user@example.test"}
    config = {"mappings": {"acme": 10, "second": 20}, "products": [4],
              "notifications": True, "acknowledgement": "Received"}
    api = Mock()
    api.catalog.return_value = [{"id": 4, "name": "Test"}]
    monkeypatch.setenv("CSC_APP_ORIGIN", HEADERS["Origin"])
    monkeypatch.setattr(main, "initialize_workspace", lambda: None)
    monkeypatch.setitem(main.app.dependency_overrides, workspace_api.actor, lambda: user)
    monkeypatch.setattr(support, "configuration", lambda: config)
    monkeypatch.setattr(support, "client", lambda row, credentials=None: api)
    with TestClient(main.app, headers=HEADERS) as browser:
        yield browser, user, api


def test_service_customer_panel(portal):
    browser, user, api = portal
    path = BASE + "/customers/acme/tickets"
    assert browser.get(path).status_code == 403
    user["role"] = "service"
    assert browser.get(BASE + "/customers/missing/tickets").status_code == 404
    api.rows.return_value = [{"id": 1, "organization_id": 10}, {"id": 2, "organization_id": 20}]
    assert [row["id"] for row in browser.get(path).json()] == [1]
    assert api.rows.call_args.kwargs["query"] == "organization_id:10"


def test_scope_and_internal_notes(portal):
    browser, user, api = portal
    own = {"id": 7, "organization_id": 10, "title": "Public", "note": "private"}
    other = {"id": 8, "organization_id": 20, "title": "Other"}
    api.rows.return_value = [own, other]
    queue = browser.get(BASE + "/tickets").json()["tickets"]
    assert [row["id"] for row in queue] == [7]
    assert "note" not in queue[0]
    api.call.return_value = other
    assert browser.get(BASE + "/tickets/8").status_code == 404
    assert browser.post(BASE + "/tickets/8/reply", json={"body": "x"}).status_code == 404
    assert browser.post(BASE + "/tickets/7/reply", json={"body": "x", "internal": True}).status_code == 403
    assert browser.get(BASE + "/settings").status_code == 403
    assert browser.get(BASE + "/notifications").status_code == 403
    api.call.return_value = own
    api.rows.return_value = [
        {"id": 1, "ticket_id": 7, "internal": False, "body": "visible"},
        {"id": 2, "ticket_id": 7, "internal": True, "body": "hidden"},
        {"id": 3, "ticket_id": 7, "body": "unspecified"},
    ]
    thread = browser.get(BASE + "/tickets/7").json()
    assert [m["body"] for m in thread["messages"]] == ["visible"]
    user["tenant"] = "unknown"
    assert browser.get(BASE + "/tickets").status_code == 403
    user["role"] = "service"
    assert len(browser.get(BASE + "/tickets/7").json()["messages"]) == 3


def test_customer_and_acknowledgement(portal):
    browser, user, api = portal
    payload = {"group": 4, "priority": 4, "title": "Example", "body": "Details"}
    assert browser.post(BASE + "/tickets", json={**payload, "tenant": "second"}).status_code == 403
    api.rows.return_value = [{"email": user["email"], "organization_id": 20, "active": True, "id": 9}]
    assert browser.post(BASE + "/tickets", json=payload).status_code == 422
    api.call.assert_not_called()
    api.rows.return_value[0]["organization_id"] = 10
    api.call.side_effect = [{"organization_id": 10, "id": 55}, {"id": 123}]
    assert browser.post(BASE + "/tickets", json=payload).status_code == 201
    assert api.call.call_args_list[0].args[2]["customer_id"] == 9
    assert api.call.call_args_list[1].args[2]["body"] == "Received"
    assert api.call.call_args_list[1].args[2]["internal"] is False


def test_csc_queue_and_routing(portal):
    browser, user, api = portal
    user["role"] = "service"
    api.rows.return_value = [{"id": 5, "organization_id": 10}, {"id": 6, "organization_id": 20}]
    assert len(browser.get(BASE + "/tickets").json()["tickets"]) == 2
    api.call.return_value = {"id": 5}
    response = browser.put(BASE + "/tickets/5", json={"group": 4, "priority": 4})
    assert response.status_code == 200
    api.call.assert_called_with("tickets/5", "PUT", {"group_id": 4, "priority_id": 4})


def test_partial_creation_does_not_repeat_ticket(portal):
    browser, user, api = portal
    api.rows.return_value = [{"email": user["email"], "organization_id": 10,
                              "active": True, "id": 9}]
    api.call.side_effect = [{"organization_id": 10, "id": 55}, support.HTTPException(502)]
    response = browser.post(BASE + "/tickets", json={
        "group": 4, "priority": 4, "title": "Example", "body": "Details",
    })
    assert response.status_code == 201
    assert response.json()["warning"]
    assert [call.args[0] for call in api.call.call_args_list] == ["tickets", "ticket_articles"]


def test_encrypted_token_bound_to_server(tmp_path, monkeypatch):
    monkeypatch.setenv("CSC_KEY_DIR", str(tmp_path))
    url = "https://support.example.test"
    secret = "test-token-opaque"
    encrypted = support.connection_keys.protect("support", url, "zammad", secret)
    assert secret.encode() not in encrypted
    config = {"endpoint": url, "credential": encrypted}
    assert support.client(config).token == secret
    with pytest.raises(support.HTTPException):
        support.client(config, support.Credentials(url="https://other.example.test"))


def test_duplicate_org_mapping_rejected(portal):
    browser, user, api = portal
    user["role"] = "service"
    api.rows.return_value = []
    result = browser.put(BASE + "/settings", json={
        "url": "https://support.example.test", "token": "fixture", "revision": 0,
        "mappings": {"acme": 4, "second": 4}, "products": [4],
        "notifications": False, "acknowledgement": "",
    })
    assert result.status_code == 422


def test_queue_scope_before_pagination(portal):
    browser, user, api = portal
    assert browser.get(BASE + "/tickets?organization=20").status_code == 403
    assert browser.put(BASE + "/tickets/5/phase", json={"phase": "resolved"}).status_code == 403
    user["role"] = "service"
    api.rows.return_value = [
        {"id": 1, "organization_id": 10, "state": "open"},
        {"id": 2, "organization_id": 10, "state": "closed"},
        {"id": 3, "organization_id": 20, "state": "open"},
    ]
    result = browser.get(BASE + "/tickets?organization=10&state=open&page=2")
    assert [row["id"] for row in result.json()["tickets"]] == [1]
    assert api.rows.call_args.kwargs["query"] == "organization_id:10 AND state.name:open"
    assert api.rows.call_args.kwargs["page"] == 2


def test_customer_account_reset_scope(portal, monkeypatch):
    from unittest.mock import MagicMock

    browser, user, _ = portal
    url = "/api/v1/workspace/tenants/acme"
    payload = {"email": "person@example.test", "password": "test-only-password"}
    assert browser.get(url + "/accounts").status_code == 403
    assert browser.put(url + "/password", json=payload).status_code == 403
    user["role"] = "service"
    connection = MagicMock()
    monkeypatch.setattr(workspace_api.db, "connect", lambda: connection)
    monkeypatch.setattr(workspace_api.db, "hash_password", lambda secret: "hashed")
    execute = connection.__enter__.return_value.execute
    execute.return_value.fetchone.return_value = None
    assert browser.put(url + "/password", json=payload).status_code == 404
    assert execute.call_args.args[1] == ("hashed", "acme", payload["email"])
    assert "role='customer'" in execute.call_args.args[0]
    execute.return_value.fetchone.return_value = {"email": payload["email"]}
    assert browser.put(url + "/password", json=payload).status_code == 200
    assert "DELETE FROM pilot_sessions" in execute.call_args.args[0]
