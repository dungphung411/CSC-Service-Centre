import hashlib
import os
import re
import secrets
from threading import BoundedSemaphore
from time import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from pydantic import BaseModel, Field

from . import pilot_db as db
from . import pilot_zabbix as zabbix

router = APIRouter(prefix="/api/v1/pilot")
COOKIE = "csc_pilot_session"
PASSWORD_SLOTS = BoundedSemaphore(2)
NumericId = Annotated[str, Path(pattern=r"^\d{1,20}$")]


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    portal: Literal["service", "customer"]


class Connection(BaseModel):
    tenant: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,62}$")
    endpoint: str = Field(min_length=12, max_length=512)
    groupId: str = Field(pattern=r"^\d{1,20}$")


def enabled():
    if os.getenv("CSC_MODE") != "pilot":
        raise HTTPException(404, "Pilot mode is disabled.")


def write_guard(request: Request):
    enabled()
    if request.headers.get("x-csc-request") != "pilot":
        raise HTTPException(403, "Invalid request header.")
    if request.headers.get("origin") != os.getenv("CSC_PILOT_ORIGIN"):
        raise HTTPException(403, "Origin does not match CSC_PILOT_ORIGIN.")


def session_digest(request: Request):
    token = request.cookies.get(COOKIE, "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return None
    return hashlib.sha256(token.encode()).digest()


def actor(request: Request):
    enabled()
    digest = session_digest(request)
    if digest is None:
        raise HTTPException(401, "Sign in to continue.")
    with db.connect() as connection:
        user = connection.execute(
            """SELECT u.email, u.role, u.tenant_slug AS tenant FROM pilot_sessions s
               JOIN pilot_users u ON u.email = s.email
               WHERE s.digest = %s AND s.expires_at > now()""",
            (digest,),
        ).fetchone()
    if not user:
        raise HTTPException(401, "Session expired. Sign in again.")
    return user


def service(user=Depends(actor)):
    if user["role"] != "service":
        raise HTTPException(403, "CSC Service access is required.")
    return user


def throttle(email: str, ip: str):
    bucket = int(time()) // 300
    with db.connect() as connection:
        connection.execute("DELETE FROM pilot_login_attempts WHERE bucket < %s", (bucket - 1,))
        allowed = True
        for subject, limit in (("ip:" + ip, 30), ("email:" + email, 6)):
            result = connection.execute(
                """INSERT INTO pilot_login_attempts VALUES (%s, %s, 1)
                   ON CONFLICT (bucket, subject) DO UPDATE
                   SET attempts = pilot_login_attempts.attempts + 1 RETURNING attempts""",
                (bucket, subject),
            ).fetchone()
            allowed = allowed and result["attempts"] <= limit
    if not allowed:
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")


@router.post("/login", dependencies=[Depends(write_guard)])
def login(payload: Login, request: Request, response: Response):
    email = payload.email.strip().lower()
    throttle(email, request.client.host if request.client else "unknown")
    with db.connect() as connection:
        user = connection.execute(
            """SELECT email, password_hash, role, tenant_slug AS tenant
               FROM pilot_users WHERE email = %s""", (email,),
        ).fetchone()
    if not PASSWORD_SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Sign-in is busy. Try again shortly.")
    try:
        valid = db.verify_password(payload.password, user["password_hash"] if user else None)
    finally:
        PASSWORD_SLOTS.release()
    if not valid or not user or user["role"] != payload.portal:
        raise HTTPException(401, "Email, password or selected portal is incorrect.")
    token = secrets.token_urlsafe(32)
    with db.connect() as connection:
        connection.execute("DELETE FROM pilot_sessions WHERE expires_at <= now() OR digest = %s",
                           (session_digest(request),))
        connection.execute("INSERT INTO pilot_sessions (digest, email) VALUES (%s, %s)",
                           (hashlib.sha256(token.encode()).digest(), email))
    response.set_cookie(COOKIE, token, httponly=True, secure=secure_cookie(),
                        samesite="strict", path="/api/v1/pilot", max_age=28800)
    return {key: user[key] for key in ("email", "role", "tenant")}


def secure_cookie():
    return os.environ["CSC_PILOT_ORIGIN"].startswith("https://")


@router.get("/session")
def session(user=Depends(actor)):
    return user


@router.post("/logout", dependencies=[Depends(write_guard)], status_code=204)
def logout(request: Request, response: Response):
    digest = session_digest(request)
    if digest:
        with db.connect() as connection:
            connection.execute("DELETE FROM pilot_sessions WHERE digest = %s", (digest,))
    response.delete_cookie(COOKIE, path="/api/v1/pilot", httponly=True,
                           secure=secure_cookie(), samesite="strict")


@router.get("/tenants", dependencies=[Depends(service)])
def tenants():
    with db.connect() as connection:
        return connection.execute(
            """SELECT t.slug, t.name, c.endpoint, c.group_id AS "groupId"
               FROM pilot_tenants t LEFT JOIN pilot_zabbix_connections c ON t.slug = c.tenant_slug
               ORDER BY t.name"""
        ).fetchall()


def check_connection(payload: Connection):
    endpoint = zabbix.verify_target(payload.tenant, payload.endpoint, payload.groupId)
    with db.connect() as connection:
        if not connection.execute(
            "SELECT 1 FROM pilot_tenants WHERE slug = %s", (payload.tenant,)
        ).fetchone():
            raise HTTPException(404, "Tenant does not exist.")
    version = zabbix.rpc(endpoint, "apiinfo.version", [], authenticated=False)
    hosts = zabbix.list_hosts(endpoint, payload.groupId)
    if not hosts:
        raise HTTPException(422, "The configured Zabbix group has no visible hosts.")
    return endpoint, {"version": str(version), "hosts": hosts}


@router.post("/connections/test", dependencies=[Depends(write_guard), Depends(service)])
def test_connection(payload: Connection):
    _, result = check_connection(payload)
    return result


@router.put("/connections", dependencies=[Depends(write_guard), Depends(service)])
def save_connection(payload: Connection):
    endpoint, result = check_connection(payload)
    with db.connect() as connection:
        connection.execute(
            """INSERT INTO pilot_zabbix_connections (tenant_slug, endpoint, group_id)
               VALUES (%s, %s, %s) ON CONFLICT (tenant_slug) DO UPDATE
               SET endpoint = EXCLUDED.endpoint, group_id = EXCLUDED.group_id, updated_at = now()""",
            (payload.tenant, endpoint, payload.groupId),
        )
    return result


def configured(tenant: str, user: dict):
    if user["role"] == "customer" and user["tenant"] != tenant:
        raise HTTPException(404, "Monitoring connection is unavailable.")
    with db.connect() as connection:
        record = connection.execute(
            "SELECT endpoint, group_id FROM pilot_zabbix_connections WHERE tenant_slug = %s",
            (tenant,),
        ).fetchone()
    if not record:
        raise HTTPException(404, "Configure a Zabbix connection for this tenant first.")
    endpoint = zabbix.verify_target(tenant, record["endpoint"], record["group_id"])
    return endpoint, record["group_id"]


@router.get("/monitoring/{tenant}/hosts")
def hosts(tenant: str, user=Depends(actor)):
    return zabbix.list_hosts(*configured(tenant, user))


@router.get("/monitoring/{tenant}/hosts/{host_id}/items")
def items(tenant: str, host_id: NumericId, user=Depends(actor)):
    rows = zabbix.list_items(*configured(tenant, user), host_id)
    return {"items": [zabbix.serialize_item(row) for row in rows[:200]], "limited": len(rows) > 200}


@router.get("/monitoring/{tenant}/hosts/{host_id}/items/{item_id}/history")
def history(tenant: str, host_id: NumericId, item_id: NumericId,
            hours: Annotated[int, Query(ge=1, le=24)] = 1, user=Depends(actor)):
    return zabbix.item_history(*configured(tenant, user), host_id, item_id, hours)
