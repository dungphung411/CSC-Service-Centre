"""Zammad notifications invalidate the queue. Ticket content stays in Zammad."""
import hashlib
import hmac
import json
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import Field
from starlette.concurrency import run_in_threadpool

from . import connection_keys, workspace_db as db
from .support import Input, support_admin, write
from .workspace_api import actor

router = APIRouter(prefix="/api/v1")
BASE = "/workspace/support/sync"


class SyncSettings(Input):
    revision: int = Field(ge=1)
    seconds: Literal[0, 15, 30, 60, 300]
    enabled: bool
    rotate: bool = False


def sync_status(admin=False, *, cursor=True):
    with db.connect() as conn:
        row = conn.execute(
            """SELECT enabled, revision, refresh_seconds, hook_enabled, hook_generation,
               hook_key IS NOT NULL AS configured FROM support_configuration"""
        ).fetchone()
        if not row:
            return {"seconds": 0, "enabled": False, "revision": 0, "cursor": 0}
        enabled = row["hook_enabled"] and row["enabled"]
        events = conn.execute(
            """SELECT id, received_at FROM support_hook_events WHERE generation=%s
               ORDER BY id DESC LIMIT %s""", (row["hook_generation"], 10 if admin else 1)
        ).fetchall() if admin or (cursor and enabled) else []
        result = {"seconds": row["refresh_seconds"] if admin or row["enabled"] else 0,
                  "enabled": enabled, "cursor": events[0]["id"] if events else 0}
        if admin:
            result.update(revision=row["revision"], configured=row["configured"],
                          enabled=row["hook_enabled"], history=events)
        return result


@router.get(BASE)
def status(user=Depends(actor)):
    result = sync_status(cursor=user["role"] == "service")
    if user["role"] != "service":
        # No global event metadata across customer boundaries.
        return {"seconds": result["seconds"], "enabled": False, "cursor": 0}
    return result


@router.get(BASE + "/settings", dependencies=[Depends(support_admin)])
def settings():
    return sync_status(True)


@router.put(BASE + "/settings", dependencies=[*write, Depends(support_admin)])
def update(payload: SyncSettings):
    secret = secrets.token_hex(32) if payload.rotate else None
    with db.connect() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(734104)")
        row = conn.execute("SELECT * FROM support_configuration FOR UPDATE").fetchone()
        if not row or row["revision"] != payload.revision:
            raise HTTPException(409, "Reload settings before changing sync.")
        key = row["hook_key"]
        if secret:
            key = connection_keys.protect("webhook", row["endpoint"], "zammad", secret)
        if payload.enabled and not key:
            raise HTTPException(422, "Generate a signature token first.")
        conn.execute(
            """UPDATE support_configuration SET refresh_seconds=%s, hook_enabled=%s,
               hook_key=%s, hook_generation=hook_generation+%s, revision=revision+1""",
            (payload.seconds, payload.enabled, key, int(payload.rotate)),
        )
    return {"revision": payload.revision + 1, "secret": secret}


def receive(raw: bytes, signature: str):
    with db.connect() as conn:
        row = conn.execute(
            """SELECT endpoint, hook_key, hook_generation FROM support_configuration
               WHERE enabled AND hook_enabled AND hook_key IS NOT NULL"""
        ).fetchone()
        if not row:
            raise HTTPException(404, "Webhook disabled.")
        secret = connection_keys.recover("webhook", row["endpoint"], "zammad", row["hook_key"])
        expected = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected.encode(), signature.encode()):
            raise HTTPException(403, "Invalid signature.")
        try:
            ticket_id = json.loads(raw)["ticket"]["id"]
            if type(ticket_id) is not int or not 0 < ticket_id < 2**63:
                raise ValueError
        except (KeyError, TypeError, ValueError, RecursionError):
            raise HTTPException(422, "Expected ticket.id.") from None
        conn.execute(
            """INSERT INTO support_hook_events(generation,fingerprint,ticket_id)
               VALUES (%s,%s,%s) ON CONFLICT DO NOTHING""",
            (row["hook_generation"], hashlib.sha256(raw).digest(), ticket_id),
        )
        conn.execute("DELETE FROM support_hook_events WHERE received_at < now() - interval '7 days'")
    return {"accepted": True}


@router.post("/webhooks/zammad", status_code=202)
async def webhook(request: Request):
    signature = request.headers.get("x-hub-signature-256", "")
    if not signature.startswith("sha256=") or len(signature) != 71:
        raise HTTPException(403, "Missing SHA-256 signature.")
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > 1_000_000:
            raise HTTPException(413, "Use a smaller webhook payload.")
        raw.extend(chunk)
    return await run_in_threadpool(receive, bytes(raw), signature)
