import base64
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
    api.organization.return_value = {"id": 10, "active": True}
    api.catalog.return_value = [{"id": 4, "name": "Test"}]
    user["support_admin"] = True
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
    assert api.call.call_count == 1
    assert api.call.call_args.args[2]["article"]["type"] == "web"
    assert api.call.call_args.args[2]["article"]["sender"] == "Customer"


def test_csc_queue_and_routing(portal):
    browser, user, api = portal
    user["role"] = "service"
    api.rows.return_value = [{"id": 5, "organization_id": 10}, {"id": 6, "organization_id": 20}]
    assert len(browser.get(BASE + "/tickets").json()["tickets"]) == 2
    api.call.return_value = {"id": 5}
    response = browser.put(BASE + "/tickets/5", json={"group": 4, "priority": 4})
    assert response.status_code == 200
    api.call.assert_called_with("tickets/5", "PUT", {"group_id": 4, "priority_id": 4})


def test_existing_acknowledgement_does_not_duplicate_zammad(portal):
    browser, user, api = portal
    api.rows.return_value = [{"email": user["email"], "organization_id": 10,
                              "active": True, "id": 9}]
    api.call.side_effect = [{"organization_id": 10, "id": 55}, support.HTTPException(502)]
    response = browser.post(BASE + "/tickets", json={
        "group": 4, "priority": 4, "title": "Example", "body": "Details",
    })
    assert response.status_code == 201
    assert not response.json()["warning"]
    assert [call.args[0] for call in api.call.call_args_list] == ["tickets"]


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


def test_admin_boundary(portal):
    browser, user, api = portal
    user["role"] = "service"
    user["support_admin"] = False
    assert browser.get(BASE + "/settings").status_code == 403
    assert browser.put(BASE + "/settings/mappings", json={"revision": 1, "mappings": {}}).status_code == 403
    api.call.assert_not_called()


def test_attachment_scope(portal):
    browser, _, api = portal
    path = BASE + "/tickets/7/articles/9/attachments/1"
    ticket = {"id": 7, "organization_id": 10}
    api.call.return_value = {**ticket, "organization_id": 20}
    assert browser.get(path).status_code == 404
    api.call.assert_called_once_with("tickets/7", expand="true")
    article = {"id": 9, "ticket_id": 7, "internal": False, "attachments": [{"id": 1}]}
    for changes in ({"internal": True}, {"ticket_id": 8}, {"attachments": []}):
        api.call.side_effect = [ticket, {**article, **changes}]
        assert browser.get(path).status_code == 404
    api.call.side_effect = [ticket, article, b"test"]
    assert browser.get(path).content == b"test"


@pytest.mark.parametrize("internal", [True, False])
def test_reply_forwards_files_to_one_article(portal, internal):
    browser, user, api = portal
    user["role"] = "service"
    ticket = {"id": 7, "customer_id": 8, "title": "Test"}
    contact = {"id": 8, "email": "customer@example.test", "active": True}
    upload = {"filename": "details.log", "data": "YWJj"}
    payload = {"body": "Report", "attachments": [upload], "internal": internal}
    if not internal:
        payload["recipient"] = contact["email"]
    api.call.side_effect = [ticket, {}] if internal else [ticket, contact, {}]
    assert browser.post(BASE + "/tickets/7/reply", json=payload).status_code == 200
    posts = [c.args for c in api.call.call_args_list if len(c.args) > 1]
    assert len(posts) == 1 and posts[0][:2] == ("ticket_articles", "POST")
    article = posts[0][2]
    assert article["ticket_id"] == 7 and article["internal"] is internal
    assert article["attachments"] == [{**upload, "mime-type": "text/plain"}]
    if internal:
        assert article["type"] == "note" and "to" not in article and "cc" not in article
    else:
        assert article["type"] == "email" and article["to"] == contact["email"]


def test_reply_file_limits_and_validation(portal):
    browser, _, api = portal
    api.call.return_value = {"id": 7, "organization_id": 10}
    path = BASE + "/tickets/7/reply"
    file = {"filename": "data.txt", "data": "YQ=="}
    for files in ([file] * 6, [dict(file, filename="../data.txt")], [dict(file, filename="x.png")],
                  [dict(file, filename="x.exe")], [dict(file, data="bad!")], [dict(file, data="")]):
        assert browser.post(path, json={"body": "Report", "attachments": files}).status_code == 422
    block = dict(file, data=base64.b64encode(b"a" * (2 * 1024 * 1024)).decode())
    overflow = dict(file, data=base64.b64encode(b"a" * (2 * 1024 * 1024 + 1)).decode())
    assert browser.post(path, json={"body": "Test", "attachments": [block]*4 + [overflow]}).status_code == 422
    assert all(len(c.args) == 1 for c in api.call.call_args_list)
    assert browser.post(path, json={"body": "Test", "attachments": [block]*5}).status_code == 200
    assert len(api.call.call_args.args[2]["attachments"]) == 5


def test_proxy_accepts_ten_mib_without_raising_json_limit(monkeypatch):
    import http.client
    import socket

    from fastapi import HTTPException

    conn = Mock()
    monkeypatch.setattr(socket, "gethostbyname", lambda _: "10.0.0.2")
    monkeypatch.setattr(http.client, "HTTPSConnection", lambda *args, **kwargs: conn)
    response = conn.getresponse.return_value
    response.status = 200
    api = support.Zammad("https://example.test", "")
    response.read.return_value = b"x" * (10 * 1024 * 1024)
    assert len(api.call("ticket_attachment/7/9/1", binary=True)) == 10 * 1024 * 1024
    response.read.assert_called_once_with(10 * 1024 * 1024 + 1)
    with pytest.raises(HTTPException):
        api.call("tickets/7")
    response.read.assert_called_with(4_000_001)


def test_catalog_paging_and_inactive():
    api = support.Zammad("https://example.test", "")
    api.rows = Mock(side_effect=[[{"id": 1, "name": "A", "active": True, "domain": "a.test"}],
                                 [{"id": 2, "name": "B", "active": False}], []])
    rows = api.catalog("organizations")
    assert rows[0]["domain"] == "a.test"
    assert rows[1]["active"] is False
    assert api.rows.call_count == 3


def test_mapping_validation_and_audit():
    conn = Mock()
    conn.execute.return_value.fetchall.return_value = [{"slug": "a"}, {"slug": "b"}]
    row = {"endpoint": "old", "mappings": {"a": 1}}
    catalog = {"organizations": [{"id": 1, "active": True}, {"id": 2, "active": False}]}
    for url, mapping in (("new", {"a": 1}), ("old", {"b": 2}), ("old", {"a": 1, "b": 1})):
        with pytest.raises(support.HTTPException):
            support.validate_and_audit(conn, row, url, catalog, mapping, 1, {"email": "admin"})
    support.validate_and_audit(conn, row, "old", catalog, {}, 1, {"email": "admin"})
    assert "support_mapping_audit" in conn.execute.call_args_list[0].args[0]


def test_customer_unmapped(portal):
    browser, user, api = portal
    user["tenant"] = "unlinked"
    assert browser.get(BASE + "/tickets").status_code == 403
    assert browser.get(BASE + "/tickets/7").status_code == 403
    api.call.assert_not_called()


def test_inactive_organization_denied(portal):
    browser, _, api = portal
    api.organization.return_value = {"id": 10, "active": False}
    assert browser.get(BASE + "/tickets").status_code == 403
    api.rows.assert_not_called()


def test_customer_cannot_manage_access(portal):
    browser, _, _ = portal
    assert browser.get(BASE + "/access").status_code == 403
    result = browser.put(BASE + "/access", json={"email": "a", "action": "grant"})
    assert result.status_code == 403


@pytest.mark.parametrize("actor,target,action,status", [
    ("b", "b", "grant", 403),
    ("a", "a", "revoke", 409),
    ("a", "customer", "grant", 422),
    ("a", "b", "nominate", 409),
])
def test_access_restrictions(actor, target, action, status):
    conn = Mock()
    conn.execute.return_value.fetchall.return_value = [
        {"email": "a", "support_admin": True}, {"email": "b", "support_admin": False},
    ]
    with pytest.raises(support.HTTPException) as error:
        support.change_access(conn, actor, support.AccessChange(email=target, action=action))
    assert error.value.status_code == status


@pytest.mark.parametrize("action,enabled", [("grant", True), ("revoke", False)])
def test_access_update_audited(action, enabled):
    conn = Mock()
    conn.execute.return_value.fetchall.return_value = [
        {"email": "a", "support_admin": True}, {"email": "b", "support_admin": not enabled},
    ]
    support.change_access(conn, "a", support.AccessChange(email="b", action=action))
    assert conn.execute.call_args_list[-2].args[1] == (enabled, "b")
    assert conn.execute.call_args.args[1] == ("a", "b", action)


@pytest.mark.parametrize("voters,expected", [("a", "nominate"), ("ab", "initial_grant")])
def test_initial_admin_requires_agreement(voters, expected):
    conn = Mock()
    conn.execute.return_value.fetchall.side_effect = [
        [{"email": name, "support_admin": False} for name in "ab"],
        [{"voter": name} for name in voters],
    ]
    support.change_access(conn, "a", support.AccessChange(email="a", action="nominate"))
    assert conn.execute.call_args.args[1] == ("a", "a", expected)
    updates = [call for call in conn.execute.call_args_list if "UPDATE pilot_users" in call.args[0]]
    assert bool(updates) == (expected == "initial_grant")


def test_dynamic_zammad_states(portal):
    browser, _, api = portal
    api.catalog.return_value = [{"id": 9, "name": "Open"}, {"id": 23, "name": "Waiting for vendor"}]
    api.rows.return_value = [
        {"id": 1, "organization_id": 10, "state_id": 23},
        {"id": 2, "organization_id": 20, "state_id": 23},
        {"id": 3, "organization_id": 10, "state_id": 9},
    ]
    result = browser.get(BASE + "/tickets?state=default").json()
    assert result["selectedState"] == "9"
    assert [item["id"] for item in result["tickets"]] == [3]
    result = browser.get(BASE + "/tickets?state=23").json()
    assert [item["id"] for item in result["tickets"]] == [1]
    assert api.rows.call_args.kwargs["query"] == "organization_id:10 AND state_id:23"
    assert browser.get(BASE + "/tickets?state=99").status_code == 422


def test_customer_inventory_counts():
    rows = [
        {"hostid": "1", "key_": "proxmox_ve.cluster.nodes.online"},
        {"hostid": "1", "key_": "proxmox_ve.cluster.quorum.status"},
        {"hostid": "1", "key_": "proxmox_ve.node.status[a]"},
        {"hostid": "1", "key_": "proxmox_ve.node.cpu[a]"},
        {"hostid": "1", "key_": "proxmox_ve.node.mem[b]"},
        {"hostid": "1", "key_": "proxmox_ve.node.qemu.status[a,101]"},
        {"hostid": "2", "key_": "system.cpu.load"},
        {"hostid": "3", "key_": "proxmox_ve.cluster.nodes.online"},
    ]
    assert workspace_api.topology_counts(["1", "2"], rows) == {"clusters": 1, "nodes": 2}
    assert workspace_api.topology_counts(["1", "3"], rows) == {"clusters": 2, "nodes": None}


def test_customer_cannot_manage_profiles(portal):
    browser, _, _ = portal
    path = "/api/v1/workspace/tenants/acme"
    assert browser.delete(path).status_code == 403
    assert browser.put(path, json={"name": "Changed"}).status_code == 403
    assert browser.put(path + "/login", json={
        "email": "other@example.test", "password": "test-password", "previous": [],
    }).status_code == 403


def test_logo_access_and_encoding(portal, monkeypatch):
    import base64
    import zlib
    from unittest.mock import MagicMock

    browser, user, _ = portal
    path = "/api/v1/workspace/tenants/acme/logo"
    pixels = bytes([10, 20, 30, 255]) * (192 * 192)
    payload = {"logo": base64.b64encode(pixels).decode()}
    assert browser.get(path).status_code == 403
    assert browser.put(path, json=payload).status_code == 403
    assert browser.delete(path).status_code == 403
    user["role"] = "service"
    assert browser.put(path, json={"logo": "not an image"}).status_code == 422
    assert browser.put(path, json={"logo": "YWJj"}).status_code == 422
    db = MagicMock()
    monkeypatch.setattr(workspace_api.db, "connect", db)
    execute = db.return_value.__enter__.return_value.execute
    assert browser.put(path, json=payload).json() == {"hasLogo": True}
    png, tenant = execute.call_args.args[1]
    assert tenant == "acme" and png.startswith(b"\x89PNG")
    assert zlib.decompress(png[41:-16]) == (b"\0" + pixels[:768]) * 192
    execute.return_value.fetchone.return_value = {"logo": png}
    response = browser.get(path)
    assert response.headers["content-type"] == "image/png" and response.content == png
    assert browser.delete(path).json() == {"hasLogo": False}
    assert execute.call_args.args[1] == (None, "acme")


def test_overview_counts_and_state_visibility(portal):
    browser, user, api = portal
    api.catalog.return_value = [
        {"id": 1, "name": "new"}, {"id": 2, "name": "open"},
        {"id": 3, "name": "pending close"}, {"id": 4, "name": "merged"},
        {"id": 5, "name": "closed"}, {"id": 6, "name": "pending reminder"},
    ]
    api.call.side_effect = [{"total_count": 72}, {"total_count": 138}, {"total_count": 145}, {"total_count": 7}]
    assert browser.get(BASE + "/overview").json() == {"new": 72, "processing": 138, "open": 145, "closed": 7}
    assert [call.kwargs for call in api.call.call_args_list] == [
        {"query": f"organization_id:10 AND state_id:{i}", "only_total_count": "true"}
        for i in ("1", "2 AND first_response_at:[* TO *]", "2", "5")
    ]
    assert browser.get(BASE + "/overview?organization=20").status_code == 403
    api.rows.return_value = [
        {"id": i, "state": name, "organization_id": 10}
        for i, name in enumerate(["open", "pending close", "merged"])
    ]
    result = browser.get(BASE + "/tickets").json()
    assert [item["name"] for item in result["states"]] == ["new", "Processing", "closed", "pending reminder"]
    assert [item["state"] for item in result["tickets"]] == ["Awaiting reply"]
    assert browser.get(BASE + "/tickets?state=3").status_code == 422
    user["role"] = "service"
    api.call.side_effect = [{"total_count": 0}, {"total_count": 3}, {"total_count": 4}, {"total_count": 8}]
    assert browser.get(BASE + "/overview?organization=20").json() == {"new": 0, "processing": 3, "open": 4, "closed": 8}
    assert api.call.call_args.kwargs["query"] == "organization_id:20 AND state_id:5"
    api.call.side_effect = [{}]
    assert browser.get(BASE + "/overview").status_code == 502


def test_mapping_save_repairs_partial_catalog(portal, monkeypatch):
    from unittest.mock import MagicMock

    browser, user, api = portal
    user["role"] = "service"
    current = {"revision": 2, "endpoint": "https://example.test",
               "mappings": {}, "catalog": {"organizations": []}}
    monkeypatch.setattr(support, "configuration", lambda: current)
    db = MagicMock()
    monkeypatch.setattr(support.db, "connect", db)
    execute = db.return_value.__enter__.return_value.execute
    execute.return_value.fetchone.return_value = current
    execute.return_value.fetchall.return_value = [{"slug": "acme"}]
    api.catalog.side_effect = lambda path: [{"id": 4, "name": path}]
    result = browser.put(BASE + "/settings/mappings", json={"revision": 2, "mappings": {"acme": 4}})
    assert result.status_code == 200
    catalog = execute.call_args.args[1][2].obj
    assert catalog["groups"][0]["name"] == "groups"
    assert catalog["priorities"][0]["name"] == "ticket_priorities"
    assert catalog["organizations"][0]["name"] == "organizations"


def test_service_product_dashboard(portal):
    browser, user, api = portal
    user["role"] = "service"
    api.catalog.side_effect = lambda name: {
        "ticket_states": [{"id": 1, "name": "new"}, {"id": 2, "name": "open"},
                          {"id": 3, "name": "closed"}],
        "groups": [{"id": 4, "name": "Virtualization"}, {"id": 5, "name": "Storage"}],
        "ticket_priorities": [],
    }[name]
    api.rows.return_value = [
        {"id": 1, "group_id": 5, "state_id": 1, "state": "new", "organization_id": 10},
        {"id": 2, "group_id": 5, "first_response_at": "2026-12-01", "state_id": 2, "state": "open", "organization_id": 10},
        {"id": 3, "group_id": 4, "state_id": 2, "state": "open", "organization_id": 10},
        {"id": 4, "group_id": 5, "state_id": 3, "state": "closed", "organization_id": 10},
        {"id": 5, "group_id": 5, "state_id": 1, "state": "new", "organization_id": 20},
    ]
    result = browser.get(BASE + "/tickets?state=active&organization=10&group=5&page=2").json()
    assert [item["state"] for item in result["tickets"]] == ["New", "Processing"]
    assert len(result["lines"]) == 2 and len(result["groups"]) == 1
    assert api.rows.call_args.kwargs["page"] == 2
    assert api.rows.call_args.kwargs["query"] == "organization_id:10 AND group_id:5 AND (state_id:1 OR state_id:2)"
    api.call.side_effect = [{"total_count": 91}, {"total_count": 4}, {"total_count": 5}]
    result = browser.get(BASE + "/overview?lines=true&group=5&organization=10&tag=backup").json()
    assert result == {"new": 91, "processing": 4, "open": 5}
    assert api.call.call_args.kwargs["query"] == 'organization_id:10 AND state_id:2 AND group_id:5 AND tags:"backup"'
    assert browser.get(BASE + "/tickets?tag=bad:filter").status_code == 422


def test_service_filters_are_private(portal):
    browser, _, api = portal
    for path in ("/tickets?group=2", "/overview?tag=backup", "/overview?group=3"):
        assert browser.get(BASE + path).status_code == 403
    api.call.assert_not_called()


def test_hook_auth_dedupe_and_redaction(portal, monkeypatch, tmp_path):
    import hashlib
    import hmac
    from unittest.mock import MagicMock
    from app import support_sync

    browser, _, _ = portal
    monkeypatch.setenv("CSC_KEY_DIR", str(tmp_path))
    db = MagicMock()
    monkeypatch.setattr(support_sync.db, "connect", db)
    execute = db.return_value.__enter__.return_value.execute
    url = "https://example.test"
    execute.return_value.fetchone.return_value = {
        "endpoint": url, "hook_generation": 3,
        "hook_key": support.connection_keys.protect("webhook", url, "zammad", "fixture"),
    }
    path = "/api/v1/webhooks/zammad"
    body = b'{"ticket":{"id":55},"article":{"body":"sensitive text"}}'
    assert browser.post(path, content=body).status_code == 403

    def headers(raw):
        return {"X-Hub-Signature-256": "sha256=" + hmac.new(b"fixture", raw, hashlib.sha256).hexdigest()}

    assert browser.post(path, content=body+b" ", headers=headers(body)).status_code == 403
    assert browser.post(path, content=b"{}", headers=headers(b"{}")).status_code == 422
    assert browser.post(path, content=body, headers=headers(body)).status_code == 202
    insert = execute.call_args_list[-2].args
    assert "ON CONFLICT DO NOTHING" in insert[0]
    assert insert[1] == (3, hashlib.sha256(body).digest(), 55)
    assert "sensitive text" not in repr(execute.call_args_list)


def test_sync_customer_cannot_see_delivery_history(portal, monkeypatch):
    from app import support_sync
    browser, _, _ = portal
    monkeypatch.setattr(support_sync, "sync_status", lambda *, cursor: {"enabled": True, "cursor": 44, "seconds": 60})
    assert browser.get(BASE + "/sync").json() == {"enabled": False, "cursor": 0, "seconds": 60}
    assert browser.get(BASE + "/sync/settings").status_code == 403
    assert browser.put(BASE + "/sync/settings", json={
        "seconds": 60, "revision": 1, "enabled": True, "rotate": True,
    }).status_code == 403


def test_group_cards_and_followups():
    groups = [{"id": 1, "name": "Desk"}, {"id": 2, "name": "Other"}, {"id": 3, "name": "Virtual"}]
    styles = {"1": {"order": 2}, "2": {"hidden": True}, "3": {"label": "Compute", "order": 1}}
    assert [line["name"] for line in support.display_lines(groups, styles)] == ["Compute", "Desk"]
    ticket = {"state": "open", "last_contact_customer_at": "2026-12-01T01:00:00Z",
              "last_contact_agent_at": "2026-12-01T00:00:00Z", "escalation_at": "2026-12-01T02:00:00Z"}
    assert support.summary(ticket)["customerReplied"]
    assert support.summary(ticket)["escalationAt"] == ticket["escalation_at"]
    assert not support.customer_followup({**ticket, "last_contact_agent_at": None})
    assert not support.customer_followup({**ticket, "last_contact_agent_at": "2026-12-01T01:15:00Z"})


def test_service_reply_email_and_private_note(portal):
    browser, user, api = portal
    user["role"] = "service"
    ticket = {"id": 7, "customer_id": 8, "title": "Test"}
    contact = {"id": 8, "email": "customer@example.test", "active": True}
    path = BASE + "/tickets/7"
    api.rows.return_value = []
    api.call.side_effect = [ticket, contact, ticket, contact, {}, ticket, contact, ticket, {}]
    assert browser.get(path).json()["recipient"] == contact["email"]
    payload = {"recipient": contact["email"], "body": "Reply"}
    assert browser.post(path + "/reply", json=payload).status_code == 200
    api.call.assert_called_with("ticket_articles", "POST", {
        "ticket_id": 7, "type": "email", "to": contact["email"], "sender": "Agent",
        "subject": "Test", "internal": False, "content_type": "text/plain", "body": "Reply",
    })
    payload["recipient"] = "other@example.test"
    assert browser.post(path + "/reply", json=payload).status_code == 409
    assert api.call.call_args.args == ("users/8",)
    assert browser.post(path + "/reply", json={"internal": True, "body": "Private"}).status_code == 200
    note = api.call.call_args.args[2]
    assert note["type"] == "note" and note["internal"] and "to" not in note


def test_portal_reply_stays_web(portal):
    browser, _, api = portal
    api.call.side_effect = [{"id": 7, "organization_id": 10}, {}]
    assert browser.post(BASE + "/tickets/7/reply", json={"body": "Test"}).status_code == 200
    message = api.call.call_args.args[2]
    assert message["type"] == "web" and message["sender"] == "Customer" and "to" not in message


def test_automatic_mail_and_internal_notes_in_timeline(portal):
    browser, user, api = portal
    api.call.return_value = {"id": 7, "organization_id": 10}
    mail = {"ticket_id": 7, "sender": "System", "type": "email", "to": "team@example.test",
            "subject": "Notification", "internal": True}
    api.rows.return_value = [dict(mail, id=3, type="note"), dict(mail, id=2), dict(mail, id=1, internal=False)]
    path = BASE + "/tickets/7"
    public = browser.get(path).json()["messages"]
    assert len(public) == 1 and public[0]["automatic"] and public[0]["to"] is None
    user["role"] = "service"
    messages = browser.get(path).json()["messages"]
    assert [(m["id"], m["automatic"]) for m in messages] == [(1, True), (2, True), (3, False)]
    assert messages[1]["to"] == mail["to"] and messages[1]["internal"]


def test_reply_all_verifies_latest_customer_cc(portal):
    browser, user, api = portal
    path = BASE + "/tickets/7"
    ticket = {"id": 7, "organization_id": 10, "customer_id": 8}
    contact = {"id": 8, "email": "client@example.test", "active": True}
    mail = {"ticket_id": 7, "internal": False, "type": "email", "sender": "Customer",
            "from": contact["email"], "to": "CSC <desk@example.test>", "bcc": "hidden@example.test"}
    api.rows.return_value = [
        dict(mail, id=1, cc="removed@example.test"),
        dict(mail, id=2, cc='"Last, First" <a@example.test>, A@example.test, client@example.test, '
             'desk@example.test, b@example.test'),
        dict(mail, id=3, sender="System", cc="team@example.test"),
    ]
    api.call.side_effect = [ticket, ticket, contact, ticket, contact, {}, ticket, contact]
    assert browser.get(path).json()["cc"] == ["a@example.test", "b@example.test"]
    user["role"] = "service"
    assert browser.get(path).json()["cc"] == ["a@example.test", "b@example.test"]
    payload = {"recipient": contact["email"], "body": "Hello", "cc": ["b@example.test"]}
    assert browser.post(path + "/reply", json=payload).status_code == 200
    assert api.call.call_args.args[2]["cc"] == "b@example.test"
    api.rows.return_value.append(dict(mail, id=4, cc=None))
    assert browser.post(path + "/reply", json=payload).status_code == 409
    assert api.call.call_args.args == ("users/8",)


def test_portal_reply_all_only_latest_public_cc(portal):
    browser, _, api = portal
    path = BASE + "/tickets/7"
    ticket = {"id": 7, "organization_id": 10}
    mail = {"ticket_id": 7, "type": "email", "sender": "Agent", "internal": False,
            "from": "desk@example.test", "to": "client@example.test"}
    api.rows.return_value = [
        dict(mail, id=1, sender="Customer", cc="removed@example.test"),
        dict(mail, id=2, cc="user@example.test, a@example.test, b@example.test"),
        dict(mail, id=3, internal=True, cc="private@example.test"),
        dict(mail, id=4, sender="System", cc="team@example.test"),
    ]
    api.call.side_effect = [ticket, ticket, {}, {}, ticket]
    assert browser.get(path).json()["cc"] == ["a@example.test", "b@example.test"]
    payload = {"body": "Test", "cc": ["a@example.test", "b@example.test"],
               "attachments": [{"filename": "a.txt", "data": "YQ=="}]}
    assert browser.post(path + "/reply", json=payload).status_code == 200
    web, email = [call.args[2] for call in api.call.call_args_list[-2:]]
    assert web["attachments"] == email["attachments"]
    assert web["sender"] == "Customer" and web["type"] == "web" and not web["internal"]
    assert email["internal"] and email["type"] == "email" and email["to"] == "a@example.test"
    assert email["cc"] == "b@example.test" and email["body"].endswith("Test")
    api.rows.return_value.append(dict(mail, id=5, cc=""))
    assert browser.post(path + "/reply", json=payload).status_code == 409
    assert api.call.call_args.args == ("tickets/7",)


def test_portal_reply_copy_failure_returns_warning(portal):
    browser, _, api = portal
    api.rows.return_value = [{"id": 1, "ticket_id": 7, "type": "email", "sender": "Customer",
                              "internal": False, "cc": "a@example.test"}]
    api.call.side_effect = [{"id": 7, "organization_id": 10}, {}, support.HTTPException(504)]
    result = browser.post(BASE + "/tickets/7/reply", json={"body": "Test", "cc": ["a@example.test"]})
    assert result.status_code == 200 and "unconfirmed" in result.json()["warning"]


def test_product_choices_and_scoped_requesters(portal):
    browser, user, api = portal
    groups = [{"name": "01 Proxmox", "id": 9}, {"name": "Users", "id": 10}]
    assert support.product_options({"products": []}, groups) == groups[:1]
    assert support.product_options({"products": ["10"]}, groups) == groups[1:]
    style = {"9": {"hidden": True, "label": "PVE"}}
    assert support.product_options({"products": [9], "line_styles": style}, groups) == [{"id": 9, "name": "PVE"}]
    path = BASE + "/requesters?tenant=acme"
    assert browser.get(path).status_code == 403
    user["role"] = "service"
    api.rows.return_value = [{"email": "a@example.test", "organization_id": 10, "active": True},
                             {"email": "b@example.test", "organization_id": 20, "active": True}]
    assert browser.get(path).json() == ["a@example.test"]


def test_create_with_files(portal):
    browser, user, api = portal
    api.rows.return_value = [{"email": user["email"], "organization_id": 10, "active": True, "id": 9}]
    api.call.return_value = {"organization_id": 10, "id": 55}
    payload = {"group": 4, "priority": 4, "title": "Test", "body": "Log",
               "attachments": [{"filename": "report.txt", "data": "YWJj"}]}
    assert browser.post(BASE + "/tickets", json=payload).status_code == 201
    files = api.call.call_args.args[2]["article"]["attachments"]
    assert files == [{"filename": "report.txt", "data": "YWJj", "mime-type": "text/plain"}]
    for filename, data in [("../a.txt", "YWJj"), ("a.exe", "YWJj"), ("a.png", "bad!")]:
        payload["attachments"] = [{"filename": filename, "data": data}]
        assert browser.post(BASE + "/tickets", json=payload).status_code == 422
    assert api.call.call_count == 1

def test_private_monitoring_ticket_boundary(portal):
    browser, user, api = portal
    ticket = {"id": 7, "organization_id": 10, "group": support.INTERNAL_GROUP}
    api.call.return_value = ticket
    api.rows.return_value = [ticket]
    assert browser.get(BASE + "/tickets").json()["tickets"] == []
    assert browser.get(BASE + "/tickets/7").status_code == 404
    assert browser.post(BASE + "/tickets/7/reply", json={"body": "hello"}).status_code == 404
    user["role"] = "service"
    api.rows.return_value = []
    assert browser.get(BASE + "/tickets/7").json()["private"]
    assert browser.post(BASE + "/tickets/7/reply", json={"body": "hello"}).status_code == 403
    assert browser.post(BASE + "/tickets/7/reply", json={"body": "note", "internal": True}).status_code == 200
    assert api.call.call_args.args[2]["internal"] is True
    assert support.product_options({"products": [7]}, [{"name": support.INTERNAL_GROUP, "id": 7}]) == []


def test_notify_customer_uses_separate_email(portal, monkeypatch):
    from unittest.mock import MagicMock
    browser, user, api = portal
    api.rows.return_value = [{"id": 9, "email": user["email"], "active": True, "organization_id": 10}]
    payload = {"title": "Public update", "body": "Hello", "group": 4, "priority": 4, "notifyIncident": 8}
    assert browser.post(BASE + "/tickets", json=payload).status_code == 403
    user["role"] = "service"
    payload.update(tenant="acme", email=user["email"])
    db = MagicMock()
    monkeypatch.setattr(support.db, "connect", db)
    fetch = db.return_value.__enter__.return_value.execute.return_value.fetchone
    fetch.return_value = {"tenant": "second", "ticket": None}
    assert browser.post(BASE + "/tickets", json=payload).status_code == 409
    fetch.return_value = {"tenant": "acme", "ticket": None}
    api.call.return_value = {"id": 10, "organization_id": 10}
    assert browser.post(BASE + "/tickets", json=payload).status_code == 201
    message = api.call.call_args.args[2]["article"]
    assert message["to"] == user["email"] and message["type"] == "email"
    assert not message["internal"] and message["sender"] == "Agent" and message["body"] == "Hello"


def test_batch_counts_are_scoped_and_bounded(portal):
    browser, user, api = portal
    url = BASE + "/overview/lines?groups=4,5,4&organization=10"
    assert browser.get(url).status_code == 403
    user["role"] = "service"
    assert browser.get(url + "0").status_code == 409
    assert browser.get(BASE + "/overview/lines?groups=1,2,3,4,5").status_code == 422
    api.catalog.return_value = [{"id": 1, "name": "new"}, {"id": 2, "name": "open"}]
    api.call.return_value = {"total_count": 0}
    data = browser.get(url).json()
    assert set(data) == {"4", "5"}
    assert data["4"] == {"new": 0, "open": 0, "processing": 0}
    api.catalog.assert_called_once_with("ticket_states")
    assert api.call.call_count == 6
    assert all("organization_id:10" in c.kwargs["query"] for c in api.call.call_args_list)
