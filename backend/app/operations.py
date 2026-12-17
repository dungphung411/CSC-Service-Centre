from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb
from pydantic import Field

from . import support, workspace_db as db, zabbix
from .workspace_api import (
    PASSWORD_SLOTS, CustomerLogin, ReplaceLogin, configured, replace_login,
    service, write_guard,
)

router = APIRouter(prefix="/api/v1/workspace", dependencies=[Depends(service)])
write = [Depends(write_guard)]


class Incident(support.Input):
    tenant: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=255)
    severity: int = Field(ge=0, le=5)
    note: str = Field(default="", max_length=4000)
    event: str | None = Field(default=None, pattern=r"^[0-9]{1,20}$")


class Update(support.Input):
    revision: int = Field(ge=1)
    status: Literal["New", "Investigating", "Resolved"]
    note: str = Field(default="", max_length=4000)
    ticket: int | None = Field(default=None, gt=0)


def problems(tenant, user, event=None):
    target = configured(tenant, user)
    params = {"groupids": [target.group_id], "output": ["eventid", "name", "severity", "clock"],
              "recent": False, "sortfield": "eventid", "sortorder": "DESC", "limit": 100}
    if event:
        params["eventids"] = [event]
    return zabbix.records(target, "problem.get", params)


@router.get("/incidents/problems/{tenant}")
def active_problems(tenant: str, user=Depends(service)):
    return problems(tenant, user)


@router.get("/incidents")
def incidents():
    with db.connect() as conn:
        return conn.execute("""SELECT id, tenant, customer, title, severity, status, event, ticket,
            revision, created_at, updated_at, internal_ticket, auto_state, recovery_at FROM workspace_incidents
            ORDER BY status='Resolved', severity DESC, updated_at DESC""").fetchall()


@router.get("/incidents/{incident_id}")
def incident(incident_id: int):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM workspace_incidents WHERE id=%s", (incident_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Incident unavailable.")
    row.pop("auto_source", None)
    row.pop("binding", None)
    return row


def entry(user, status, note, ticket=None):
    return Jsonb([{"actor": user["email"], "status": status, "note": note, "ticket": ticket}])


@router.post("/incidents", dependencies=write, status_code=201)
def report(payload: Incident, user=Depends(service)):
    if payload.event:
        source = next((p for p in problems(payload.tenant, user, payload.event)
                       if str(p["eventid"]) == payload.event), None)
        if not source:
            raise HTTPException(409, "Problem no longer active. Refresh Zabbix.")
        payload.severity = int(source["severity"])
    try:
        with db.connect() as conn:
            row = conn.execute("""INSERT INTO workspace_incidents
                (tenant,customer,title,severity,event,history)
                SELECT slug,name,%s,%s,%s,jsonb_build_array((%s::jsonb->0) ||
                    jsonb_build_object('at',now())) FROM pilot_tenants WHERE slug=%s RETURNING id""",
                (payload.title, payload.severity, payload.event, entry(user, "New", payload.note),
                 payload.tenant)).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "This Zabbix event already has an incident.") from None
    if not row:
        raise HTTPException(404, "Unknown customer.")
    return row


@router.put("/incidents/{incident_id}", dependencies=write)
def update(incident_id: int, payload: Update, user=Depends(service)):
    current = incident(incident_id)
    if payload.status == "Resolved" and current["status"] != "Resolved" and not payload.note:
        raise HTTPException(422, "Describe the resolution.")
    if payload.ticket and current["ticket"] != payload.ticket:
        config = support.configuration()
        org = config and config["mappings"].get(current["tenant"])
        if not org:
            raise HTTPException(409, "Map this customer in Zammad settings first.")
        support.checked(support.client(config), payload.ticket, org)
    with db.connect() as conn:
        row = conn.execute("""UPDATE workspace_incidents SET status=%s, ticket=%s,
            history=history || jsonb_build_array((%s::jsonb->0) || jsonb_build_object('at',now())),
            revision=revision+1, updated_at=now()
            WHERE id=%s AND revision=%s RETURNING id""",
            (payload.status, payload.ticket, entry(user, payload.status, payload.note, payload.ticket),
             incident_id, payload.revision)).fetchone()
    if not row:
        raise HTTPException(409, "Incident changed. Refresh and try again.")
    return row


class Account(CustomerLogin):
    role: Literal["service", "customer"]
    tenant: str | None = None


@router.get("/users", dependencies=[Depends(support.support_admin)])
def users():
    with db.connect() as conn:
        return conn.execute("""SELECT email, role, tenant_slug AS tenant, support_admin
            FROM pilot_users ORDER BY role DESC,email""").fetchall()


@router.post("/users", dependencies=write, status_code=201)
def add_user(payload: Account, admin=Depends(support.support_admin)):
    if payload.role == "customer":
        if not payload.tenant:
            raise HTTPException(422, "Select a customer.")
        return replace_login(payload.tenant, ReplaceLogin(email=payload.email,
                             password=payload.password, previous=[]))
    password = payload.password.get_secret_value()
    email = payload.email.lower()
    if payload.tenant is not None or not 8 <= len(password) <= 128 or not password.strip() or "\x00" in email:
        raise HTTPException(422, "Check service email and password (8–128 characters).")
    with PASSWORD_SLOTS:
        digest = db.hash_password(password)
    try:
        with db.connect() as conn:
            conn.execute("INSERT INTO pilot_users(email,password_hash,role) VALUES (%s,%s,'service')",
                         (email, digest))
            conn.execute("INSERT INTO support_access_audit(actor,target,action) VALUES (%s,%s,'create_service')",
                         (admin["email"], email))
    except UniqueViolation:
        raise HTTPException(409, "Email already in use.") from None
    return {"email": email}
