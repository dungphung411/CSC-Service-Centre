from unittest.mock import MagicMock, Mock

import pytest
from fastapi import HTTPException

from app import automation as auto

ROW = {"id": 7, "customer": "Test", "event": "81", "title": "Disk", "severity": 4,
       "internal_ticket": 51, "ticket": 91, "status": "New", "revision": 3}
PRIVATE = {"id": 51, "title": "[CSC-INTERNAL] INC-7 · Disk", "group_id": 2, "customer_id": 3, "organization_id": None}


def test_worker_creates_private_note_and_deduplicates():
    api = Mock()
    api.call.return_value = PRIVATE
    conn = MagicMock()
    auto.create_private(conn, ROW, (api, 2, 3), ["server", 2, 3], 1)
    body = api.call.call_args_list[0].args[2]
    assert body["customer_id"] == 3 and body["organization_id"] is None
    assert body["article"]["type"] == "note" and body["article"]["internal"]
    assert "to" not in body["article"] and "cc" not in body["article"]
    assert api.call.call_args.args[0] == "tags/add"
    conn.execute.return_value.fetchone.return_value = None
    api.call.reset_mock()
    auto.create_private(conn, ROW, (api, 2, 3), ["server", 2, 3], 1)
    api.call.assert_not_called()


def test_requester_must_be_isolated(monkeypatch):
    api = Mock()
    monkeypatch.setattr(auto.support, "client", lambda c: api)
    policy = auto.Policy(requester="ops@example.test", reviewed=True)
    api.catalog.return_value = [{"id": 2, "name": auto.support.INTERNAL_GROUP}]
    user = {"id": 3, "email": policy.requester, "active": True, "organization_id": 42}
    api.rows.return_value = [user]
    with pytest.raises(HTTPException):
        auto.destination({}, policy)
    user["organization_id"] = None
    assert auto.destination({}, policy) == (api, 2, 3)


@pytest.mark.parametrize("close", [False, True])
def test_recovery_only_touches_verified_internal_ticket(close):
    api = Mock()
    api.call.return_value = PRIVATE
    conn = MagicMock()
    conn.execute.return_value.fetchone.return_value = {"ready": False}
    policy = auto.Policy(close=close)
    auto.recover(conn, ROW, (api, 2, 3), policy, 1)
    api.call.assert_not_called()
    conn.execute.return_value.fetchone.return_value = {"ready": True}
    auto.recover(conn, ROW, (api, 2, 3), policy, 1)
    path, method, body = api.call.call_args.args
    assert path == "tickets/51" and method == "PUT"
    assert body["article"]["internal"] and body["article"]["type"] == "note"
    assert (body.get("state") == "closed") == close
    api.call.reset_mock()
    api.call.return_value = dict(PRIVATE, organization_id=42)
    auto.recover(conn, ROW, (api, 2, 3), policy, 1)
    api.call.assert_called_once_with("tickets/51")


def test_sync_requires_recovery_evidence_and_skips_suppressed(monkeypatch):
    conn = MagicMock()
    conn.execute.return_value.fetchall.return_value = [dict(ROW, binding=None, trigger_ref="42", recovery_at=None)]
    rule = {"policy": {"enabled": True}, "tenant": "test", "source": ["host", "1"],
            "destination": None, "revision": 1}
    monkeypatch.setattr(auto, "configured", lambda *a: Mock(endpoint="host", group_id="1"))
    recover = Mock()
    monkeypatch.setattr(auto, "recover", recover)
    p = {"eventid": "82", "severity": "5", "objectid": "42", "suppressed": "1"}
    events = [{"eventid": "81", "r_eventid": "123"}]
    records = Mock(side_effect=[[p], events, [], [], [], events])
    monkeypatch.setattr(auto.zabbix, "records", records)
    auto.sync(conn, rule)
    assert not any("INSERT" in c.args[0] for c in conn.execute.call_args_list)
    auto.sync(conn, rule)
    recover.assert_not_called()
    auto.sync(conn, rule)
    recover.assert_called_once()


@pytest.mark.parametrize("response", [dict(PRIVATE, title="[CSC-INTERNAL] INC-70 · Disk"),
                                      dict(PRIVATE, organization_id=10), {}, None])
def test_unverified_creation_is_never_linked(response):
    conn, api = MagicMock(), Mock()
    api.call.return_value = response
    with pytest.raises(ValueError):
        auto.create_private(conn, ROW, (api, 2, 3), ["server", 2, 3], 1)
    assert conn.execute.call_count == 1
    assert "Verify creation" in conn.execute.call_args.args[0]
    assert "r.revision" in conn.execute.call_args.args[0]
    assert api.call.call_count == 1


def test_ambiguous_post_is_not_retried():
    conn, api = MagicMock(), Mock()
    conn.execute.return_value.fetchone.side_effect = [{"id": 7}, None]
    api.call.side_effect = HTTPException(504, "Unknown outcome")
    with pytest.raises(HTTPException):
        auto.create_private(conn, ROW, (api, 2, 3), ["server", 2, 3], 1)
    auto.create_private(conn, ROW, (api, 2, 3), ["server", 2, 3], 1)
    assert api.call.call_count == 1
