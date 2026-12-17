import base64
import binascii
import struct
import zlib
import hashlib
import os
import re
import secrets
from threading import BoundedSemaphore
from time import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from . import workspace_db as db
from . import connection_keys, zabbix

router = APIRouter(prefix="/api/v1/workspace")
COOKIE = "csc_workspace_session"
PASSWORD_SLOTS = BoundedSemaphore(2)
NumericId = Annotated[str, Path(pattern=r"^\d{1,20}$")]


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    portal: Literal["service", "customer"]


class CustomerLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+$")
    password: SecretStr


# The browser sends a 192x192 RGBA raster. Never serve user-supplied file bytes.
LOGO_SIZE = 192


class LogoInput(BaseModel):
    logo: str = Field(max_length=196608)


def encode_logo(value: str) -> bytes:
    try:
        pixels = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(422, "Invalid logo data.") from None
    stride = LOGO_SIZE * 4
    if len(pixels) != stride * LOGO_SIZE:
        raise HTTPException(422, "Invalid logo size.")

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", LOGO_SIZE, LOGO_SIZE, 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + pixels[i:i+stride] for i in range(0, len(pixels), stride))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


class NewTenant(BaseModel):
    logo: str | None = Field(default=None, max_length=196608)
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,62}$")
    login: CustomerLogin | None = None


class Source(BaseModel):
    tenant: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,62}$")
    endpoint: str = Field(min_length=12, max_length=512)
    token: SecretStr | None = None
    allowHttp: bool = False


class Connection(Source):
    groupId: str = Field(pattern=r"^\d{1,20}$")


def app_origin():
    return os.getenv("CSC_APP_ORIGIN") or os.getenv("CSC_PILOT_ORIGIN") or "http://localhost:5173"


def write_guard(request: Request):
    if request.headers.get("x-csc-request") != "workspace":
        raise HTTPException(403, "Invalid request header.")
    if request.headers.get("origin") != app_origin():
        raise HTTPException(403, "Origin does not match CSC_APP_ORIGIN.")


def session_digest(request: Request):
    token = request.cookies.get(COOKIE, "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return None
    return hashlib.sha256(token.encode()).digest()


def actor(request: Request):
    digest = session_digest(request)
    if digest is None:
        raise HTTPException(401, "Sign in to continue.")
    with db.connect() as connection:
        user = connection.execute(
            """SELECT u.email, u.role, u.support_admin, u.tenant_slug AS tenant FROM pilot_sessions s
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
                        samesite="strict", path="/api/v1/workspace", max_age=28800)
    return {key: user[key] for key in ("email", "role", "tenant")}


def secure_cookie():
    return app_origin().startswith("https://")


@router.get("/session")
def session(user=Depends(actor)):
    return user


@router.post("/logout", dependencies=[Depends(write_guard)], status_code=204)
def logout(request: Request, response: Response):
    digest = session_digest(request)
    if digest:
        with db.connect() as connection:
            connection.execute("DELETE FROM pilot_sessions WHERE digest = %s", (digest,))
    response.delete_cookie(COOKIE, path="/api/v1/workspace", httponly=True,
                           secure=secure_cookie(), samesite="strict")


class CustomerEdit(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ReplaceLogin(CustomerLogin):
    previous: list[str] = Field(max_length=1000)


tenant_write = [Depends(write_guard), Depends(service)]


@router.get("/tenants/{tenant}/logo", dependencies=[Depends(service)])
def get_logo(tenant: str):
    with db.connect() as conn:
        row = conn.execute("SELECT logo FROM pilot_tenants WHERE slug=%s", (tenant,)).fetchone()
    if not row or not row["logo"]:
        raise HTTPException(404, "Logo unavailable.")
    return Response(bytes(row["logo"]), media_type="image/png", headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })


def set_logo(tenant, logo):
    with db.connect() as conn:
        result = conn.execute("UPDATE pilot_tenants SET logo=%s WHERE slug=%s", (logo, tenant))
        if not result.rowcount:
            raise HTTPException(404, "Customer unavailable.")
    return {"hasLogo": logo is not None}


@router.put("/tenants/{tenant}/logo", dependencies=tenant_write)
def upload_logo(tenant: str, payload: LogoInput):
    return set_logo(tenant, encode_logo(payload.logo))


@router.delete("/tenants/{tenant}/logo", dependencies=tenant_write)
def remove_logo(tenant: str):
    return set_logo(tenant, None)


@router.put("/tenants/{tenant}", dependencies=tenant_write)
def edit_tenant(tenant: str, payload: CustomerEdit):
    name = payload.name.strip()
    if not name or "\x00" in name:
        raise HTTPException(422, "Enter a customer name.")
    with db.connect() as conn:
        if not conn.execute("UPDATE pilot_tenants SET name=%s WHERE slug=%s", (name, tenant)).rowcount:
            raise HTTPException(404, "Customer unavailable.")
    return {"name": name}


@router.delete("/tenants/{tenant}", dependencies=[Depends(write_guard)])
def delete_tenant(tenant: str, user=Depends(service)):
    with db.connect() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(734104)")
        if not conn.execute("SELECT slug FROM pilot_tenants WHERE slug=%s FOR UPDATE", (tenant,)).fetchone():
            raise HTTPException(404, "Customer unavailable.")
        row = conn.execute("SELECT * FROM support_configuration FOR UPDATE").fetchone()
        if row and tenant in row["mappings"]:
            if not user.get("support_admin"):
                raise HTTPException(403, "Ask a Zammad administrator to unmap this customer first.")
            mappings = dict(row["mappings"])
            del mappings[tenant]
            conn.execute(
                """INSERT INTO support_mapping_audit
                (revision,actor,old_endpoint,new_endpoint,previous,current_mappings)
                VALUES (%s,%s,%s,%s,%s,%s)""",
                (row["revision"]+1, user["email"], row["endpoint"], row["endpoint"],
                 Jsonb(row["mappings"]), Jsonb(mappings)),
            )
            conn.execute("UPDATE support_configuration SET mappings=%s, revision=revision+1",
                         (Jsonb(mappings),))
        conn.execute("DELETE FROM pilot_users WHERE tenant_slug=%s AND role='customer'", (tenant,))
        conn.execute("DELETE FROM pilot_zabbix_connections WHERE tenant_slug=%s", (tenant,))
        conn.execute("DELETE FROM pilot_tenants WHERE slug=%s", (tenant,))
    return {"deleted": tenant}


@router.put("/tenants/{tenant}/login", dependencies=tenant_write)
def replace_login(tenant: str, payload: ReplaceLogin):
    password = payload.password.get_secret_value()
    email = payload.email.lower()
    if not 8 <= len(password) <= 128 or not password.strip() or "\x00" in email:
        raise HTTPException(422, "Check email and password length (8–128 characters).")
    with PASSWORD_SLOTS:
        digest = db.hash_password(password)
    try:
        with db.connect() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(734104)")
            if not conn.execute("SELECT slug FROM pilot_tenants WHERE slug=%s FOR UPDATE", (tenant,)).fetchone():
                raise HTTPException(404, "Customer unavailable.")
            accounts = conn.execute(
                "SELECT email FROM pilot_users WHERE tenant_slug=%s AND role='customer' FOR UPDATE",
                (tenant,),
            ).fetchall()
            if sorted(payload.previous) != sorted(item["email"] for item in accounts):
                raise HTTPException(409, "Login changed. Reload the customer profile.")
            # Sessions reference email with ON DELETE CASCADE. A conflict rolls back the whole change.
            conn.execute("DELETE FROM pilot_users WHERE tenant_slug=%s AND role='customer'", (tenant,))
            conn.execute(
                "INSERT INTO pilot_users(email,password_hash,role,tenant_slug) VALUES (%s,%s,'customer',%s)",
                (email, digest, tenant),
            )
    except UniqueViolation:
        raise HTTPException(409, "Email already in use.") from None
    return {"email": email}


@router.get("/tenants/{tenant}/accounts", dependencies=[Depends(service)])
def tenant_accounts(tenant: str):
    with db.connect() as conn:
        return conn.execute(
            """SELECT email FROM pilot_users WHERE tenant_slug=%s AND role='customer'
               ORDER BY email""", (tenant,)
        ).fetchall()


@router.put("/tenants/{tenant}/password", dependencies=[Depends(write_guard), Depends(service)])
def reset_customer_password(tenant: str, payload: CustomerLogin):
    password = payload.password.get_secret_value()
    if not 8 <= len(password) <= 128 or not password.strip():
        raise HTTPException(422, "Use an 8–128 character password.")
    with PASSWORD_SLOTS:
        digest = db.hash_password(password)
    with db.connect() as conn:
        account = conn.execute(
            """UPDATE pilot_users SET password_hash=%s
               WHERE tenant_slug=%s AND email=%s AND role='customer' RETURNING email""",
            (digest, tenant, payload.email),
        ).fetchone()
        if not account:
            raise HTTPException(404, "Customer account unavailable.")
        conn.execute("DELETE FROM pilot_sessions WHERE email=%s", (account["email"],))
    return {"updated": True}


@router.get("/tenants", dependencies=[Depends(service)])
def tenants():
    with db.connect() as connection:
        return connection.execute(
            """SELECT t.slug, t.name, (t.logo IS NOT NULL) AS "hasLogo", c.endpoint, c.group_id AS "groupId"
               FROM pilot_tenants t LEFT JOIN pilot_zabbix_connections c ON t.slug = c.tenant_slug
               ORDER BY t.name"""
        ).fetchall()


@router.post("/tenants", status_code=201, dependencies=[Depends(write_guard), Depends(service)])
def create_tenant(payload: NewTenant):
    name = payload.name.strip()
    if not name or "\x00" in name:
        raise HTTPException(422, "Enter a customer name.")
    if payload.login:
        password = payload.login.password.get_secret_value()
        if not 8 <= len(password) <= 128 or "\x00" in payload.login.email:
            raise HTTPException(422, "Check the email and use an 8–128 character password.")
        with PASSWORD_SLOTS:
            digest = db.hash_password(password)
    with db.connect() as connection:
        created = connection.execute(
            "INSERT INTO pilot_tenants (slug, name, logo) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
            (payload.slug, name, encode_logo(payload.logo) if payload.logo is not None else None),
        )
        if not created.rowcount:
            raise HTTPException(409, "Customer ID already exists. Choose another ID.")
        if payload.login:
            account = connection.execute(
                """INSERT INTO pilot_users (email, password_hash, role, tenant_slug)
                   VALUES (%s, %s, 'customer', %s) ON CONFLICT DO NOTHING""",
                (payload.login.email.lower(), digest, payload.slug),
            )
            if not account.rowcount:
                raise HTTPException(409, "Email already in use. Choose another email.")
    return {"slug": payload.slug, "name": name, "endpoint": None, "groupId": None,
            "hasLogo": payload.logo is not None}


def source_target(payload: Source, group: str):
    with db.connect() as connection:
        row = connection.execute(
            """SELECT c.endpoint, c.group_id, c.encrypted_token FROM pilot_tenants t
               LEFT JOIN pilot_zabbix_connections c ON t.slug = c.tenant_slug
               WHERE t.slug = %s""", (payload.tenant,)
        ).fetchone()
    if not row:
        raise HTTPException(404, "Tenant does not exist.")
    if payload.token is not None:
        return zabbix.ui_target(payload.endpoint, group, payload.token.get_secret_value().strip(),
                                payload.allowHttp)
    if row["encrypted_token"]:
        if payload.endpoint != row["endpoint"] or group != row["group_id"]:
            raise HTTPException(422, "Enter a new token to change the server or host group.")
        return stored_target(payload.tenant, row)
    return zabbix.verify_target(payload.tenant, payload.endpoint, group)


@router.post("/connections/groups", dependencies=[Depends(write_guard), Depends(service)])
def discover_groups(payload: Source):
    if payload.token is None:
        raise HTTPException(422, "Enter a Zabbix API token.")
    target = source_target(payload, "")
    groups = zabbix.records(target, "hostgroup.get", {
        "output": ["groupid", "name"], "sortfield": "name", "limit": 501,
    })
    if len(groups) > 500:
        raise HTTPException(422, "Restrict the token to at most 500 host groups.")
    return [{"id": str(row["groupid"]), "name": str(row["name"])}
            for row in groups if "groupid" in row and "name" in row]


def check_connection(payload: Connection):
    target = source_target(payload, payload.groupId)
    version = zabbix.rpc(target, "apiinfo.version", [], authenticated=False)
    hosts = zabbix.list_hosts(target)
    if not hosts:
        raise HTTPException(422, "The configured Zabbix group has no visible hosts.")
    return target, {"version": str(version), "hosts": hosts}


@router.post("/connections/test", dependencies=[Depends(write_guard), Depends(service)])
def test_connection(payload: Connection):
    _, result = check_connection(payload)
    return result


@router.put("/connections", dependencies=[Depends(write_guard), Depends(service)])
def save_connection(payload: Connection):
    target, result = check_connection(payload)
    endpoint = target.endpoint
    encrypted = None
    if payload.token is not None:
        encrypted = connection_keys.protect(payload.tenant, endpoint, payload.groupId, target.token)
    with db.connect() as connection:
        connection.execute("SELECT pg_advisory_xact_lock(734103)")
        if connection.execute(
            """SELECT 1 FROM pilot_zabbix_connections
               WHERE endpoint = %s AND group_id = %s AND tenant_slug <> %s""",
            (endpoint, payload.groupId, payload.tenant),
        ).fetchone():
            raise HTTPException(409, "This host group is assigned to another customer.")
        if encrypted is None:
            current = connection.execute(
                "SELECT * FROM pilot_zabbix_connections WHERE tenant_slug = %s", (payload.tenant,)
            ).fetchone()
            if current and current["encrypted_token"]:
                if stored_target(payload.tenant, current) != target:
                    raise HTTPException(409, "Connection changed. Reload and try again.")
                return result
        connection.execute(
            """INSERT INTO pilot_zabbix_connections (tenant_slug, endpoint, group_id, encrypted_token)
               VALUES (%s, %s, %s, %s) ON CONFLICT (tenant_slug) DO UPDATE
               SET endpoint = EXCLUDED.endpoint, group_id = EXCLUDED.group_id,
                   encrypted_token = EXCLUDED.encrypted_token, updated_at = now()""",
            (payload.tenant, endpoint, payload.groupId, encrypted),
        )
    return result


def stored_target(tenant, record):
    endpoint, group = record["endpoint"], record["group_id"]
    if record["encrypted_token"]:
        token = connection_keys.recover(tenant, endpoint, group, record["encrypted_token"])
        return zabbix.ui_target(endpoint, group, token, True)
    return zabbix.verify_target(tenant, endpoint, group)


def configured(tenant: str, user: dict):
    if user["role"] == "customer" and user["tenant"] != tenant:
        raise HTTPException(404, "Monitoring connection is unavailable.")
    with db.connect() as connection:
        record = connection.execute(
            "SELECT endpoint, group_id, encrypted_token FROM pilot_zabbix_connections WHERE tenant_slug = %s",
            (tenant,),
        ).fetchone()
    if not record:
        raise HTTPException(404, "Configure a Zabbix connection for this tenant first.")
    return stored_target(tenant, record)


def topology_counts(ids, rows):
    clusters = set()
    nodes = set()
    for row in rows:
        host = str(row.get("hostid"))
        if host not in ids:
            continue
        key = row.get("key_", "")
        if key.startswith("proxmox_ve.cluster."):
            clusters.add(host)
        match = re.fullmatch(r'proxmox_ve\.node\.(?:status|cpu|mem|maxmem|uptime|ip)\[([^,\]]+)\]', key)
        if match:
            nodes.add((host, match[1].strip('"')))
    sources = {host for host, _ in nodes}
    return {"clusters": len(clusters), "nodes": len(nodes) if nodes and clusters <= sources else None}


@router.get("/monitoring/{tenant}/inventory")
def inventory(tenant: str, user=Depends(actor)):
    target = configured(tenant, user)
    hosts = zabbix.list_hosts(target)
    ids = [host["id"] for host in hosts]
    rows = zabbix.records(target, "item.get", {
        "hostids": ids, "output": ["hostid", "key_"], "filter": {"status": "0"},
        "search": {"key_": ["proxmox_ve.cluster.", "proxmox_ve.node.status[",
                            "proxmox_ve.node.cpu[", "proxmox_ve.node.mem[",
                            "proxmox_ve.node.maxmem[", "proxmox_ve.node.uptime[", "proxmox_ve.node.ip["]},
        "startSearch": True, "searchByAny": True, "limit": 10001,
    }) if ids else []
    if len(rows) > 10000:
        raise HTTPException(422, "Inventory exceeds the 10,000 item limit.")
    return {"hosts": hosts, **topology_counts(ids, rows)}


@router.get("/monitoring/{tenant}/clusters")
def clusters(tenant: str, user=Depends(actor)):
    target = configured(tenant, user)
    ids = [host["id"] for host in zabbix.list_hosts(target)]
    if not ids:
        return []
    rows = zabbix.records(target, "item.get", {
        "hostids": ids, "output": ["hostid"],
        "filter": {"status": "0"}, "search": {"key_": "proxmox_ve.cluster."},
        "startSearch": True,
    })
    return sorted({str(row["hostid"]) for row in rows if str(row.get("hostid")) in ids})


@router.get("/monitoring/{tenant}/hosts")
def hosts(tenant: str, user=Depends(actor)):
    return zabbix.list_hosts(configured(tenant, user))


@router.get("/monitoring/{tenant}/hosts/{host_id}/items")
def items(tenant: str, host_id: NumericId, user=Depends(actor)):
    target = configured(tenant, user)
    rows = zabbix.list_items(target, host_id)
    items = [zabbix.serialize_item(row) for row in rows[:200]]
    addresses = {}
    if any(item["key"].startswith("proxmox_ve.node.") for item in items):
        addresses = zabbix.node_addresses(target, host_id)
    vms = []
    if any(item["key"].startswith("proxmox_ve.") for item in items):
        vms = zabbix.records(target, "item.get", {
            "hostids": [host_id], "output": ["itemid", "name", "key_", "units", "lastclock",
                                            "lastvalue", "state"],
            "filter": {"status": "0"}, "startSearch": True,
            "search": {"key_": "proxmox_ve.node.qemu.status["}, "limit": 501,
        })
    return {"items": items, "limited": len(rows) > 200, "nodeAddresses": addresses,
            "vms": [zabbix.serialize_item(vm) for vm in vms[:500]], "vmLimited": len(vms) > 500}


@router.get("/monitoring/{tenant}/hosts/{host_id}/items/{item_id}/history")
def history(tenant: str, host_id: NumericId, item_id: NumericId,
            hours: Annotated[int, Query(ge=1, le=24)] = 1, user=Depends(actor)):
    return zabbix.item_history(configured(tenant, user), host_id, item_id, hours)
