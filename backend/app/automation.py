"""Read-only Zabbix polling. Automated Zammad writes are internal notes only."""
import asyncio
import logging
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import Field

from . import support, workspace_db as db, zabbix
from .workspace_api import configured, write_guard

router = APIRouter(prefix="/api/v1/workspace/automation", dependencies=[Depends(support.support_admin)])
log = logging.getLogger("uvicorn.error")


class Policy(support.Input):
    enabled: bool = False
    minimum: int = Field(default=3, ge=0, le=5)
    tickets: bool = False
    threshold: int = Field(default=4, ge=0, le=5)
    requester: str = Field(default="", max_length=254)
    resolve: bool = True
    minutes: int = Field(default=15, ge=1, le=1440)
    close: bool = False
    reviewed: bool = False


def destination(config, policy):
    if not policy.reviewed or not re.fullmatch(r"[\w.+-]+@[\w.-]+", policy.requester):
        raise HTTPException(422, "Confirm internal trigger exclusions and provide a dedicated mailbox.")
    api = support.client(config)
    groups = [g for g in api.catalog("groups") if g["name"] == support.INTERNAL_GROUP]
    people = [p for p in api.rows("users/search", query=f'email:"{policy.requester}"', per_page=10)
              if (p.get("email") or "").lower() == policy.requester.lower() and p.get("active") is True
              and "organization_id" in p and p["organization_id"] is None and not p.get("organization_ids")]
    if len(groups) != 1 or len(people) != 1:
        raise HTTPException(422, "Check CSC Internal Monitoring group and active requester without an organization.")
    return api, groups[0]["id"], people[0]["id"]


@router.get("/{tenant}")
def settings(tenant: str):
    with db.connect() as conn:
        return conn.execute("SELECT policy,last_run,result FROM incident_rules WHERE tenant=%s",
                            (tenant,)).fetchone() or {"policy": Policy().model_dump()}


@router.put("/{tenant}", dependencies=[Depends(write_guard)])
def save(tenant: str, payload: Policy, admin=Depends(support.support_admin)):
    endpoint = None
    source = None
    if payload.enabled:
        target = configured(tenant, admin)
        source = [target.endpoint, target.group_id]
        if payload.tickets:
            if payload.threshold < payload.minimum:
                raise HTTPException(422, "Ticket severity must be at least the incident threshold.")
            config = support.configuration()
            _, group, uid = destination(config, payload)
            endpoint = [config["endpoint"], group, uid]
    with db.connect() as conn:
        conn.execute("""INSERT INTO incident_rules(tenant,policy,source,destination,editor)
            VALUES (%s,%s,%s,%s,%s) ON CONFLICT(tenant) DO UPDATE SET policy=excluded.policy,
            source=excluded.source,destination=excluded.destination,editor=excluded.editor,
            result=NULL,last_run=NULL,revision=incident_rules.revision+1""",
            (tenant, Jsonb(payload.model_dump()), Jsonb(source), Jsonb(endpoint), admin["email"]))
    return {"policy": payload.model_dump()}


def history(note, status):
    return Jsonb([{"actor": "CSC Automation", "note": note, "status": status,
                   "at": datetime.now(timezone.utc).isoformat()}])


def internal_payload(row, group, uid):
    return {"title": f"[CSC-INTERNAL] INC-{row['id']} · "+row["title"][:130],
            "group_id": group, "customer_id": uid, "organization_id": None,
            "article": support.article(f"INC-{row['id']} · {row['customer']} · Zabbix #{row['event']}\n"
                                       f"Severity {row['severity']} · {row['title']}", internal=True)}


def private_ticket(ticket, group, uid, incident_id):
    return (isinstance(ticket, dict) and type(ticket.get("id")) is int and ticket["id"] > 0
            and ticket.get("group_id") == group and ticket.get("customer_id") == uid
            and "organization_id" in ticket and ticket["organization_id"] is None
            and str(ticket.get("title")).startswith(f"[CSC-INTERNAL] INC-{incident_id} "))


def create_private(conn, row, dest, binding, rule_revision):
    api, group, uid = dest
    # Commit the claim before POST. A timeout may mean Zammad already created it.
    if not conn.execute("""UPDATE workspace_incidents SET auto_state='Verify creation in Zammad'
        WHERE id=%s AND auto_state='Pending' AND status!='Resolved' AND internal_ticket IS NULL
        AND revision=%s AND EXISTS (SELECT 1 FROM incident_rules r
            WHERE r.tenant=workspace_incidents.tenant AND r.revision=%s AND r.policy->>'enabled'='true')
        RETURNING id""", (row["id"], row["revision"], rule_revision)).fetchone():
        return
    ticket = api.call("tickets", "POST", internal_payload(row, group, uid))
    if not private_ticket(ticket, group, uid, row["id"]):
        raise ValueError("Unexpected internal ticket")
    conn.execute("""UPDATE workspace_incidents SET internal_ticket=%s,binding=%s,auto_state='Internal',
        revision=revision+1,history=history || %s WHERE id=%s""",
        (ticket["id"], Jsonb(binding), history("Internal ticket ID "+str(ticket["id"]), row["status"]), row["id"]))
    try:
        api.call("tags/add", "POST", {"object": "Ticket", "o_id": ticket["id"], "item": "internal-monitoring"})
    except HTTPException:
        conn.execute("UPDATE workspace_incidents SET auto_state='Check monitoring tag' WHERE id=%s", (row["id"],))


def recover(conn, row, dest, policy, rule_revision):
    marked = conn.execute("""UPDATE workspace_incidents SET recovery_at=COALESCE(recovery_at,now())
        WHERE id=%s AND status!='Resolved'
        RETURNING recovery_at <= now() - make_interval(mins => %s) AS ready""",
        (row["id"], policy.minutes)).fetchone()
    if not marked or not marked["ready"]:
        return
    note = f"Zabbix recovery confirmed after {policy.minutes} minutes."
    tid = row["internal_ticket"]
    if not conn.execute("""UPDATE workspace_incidents SET status='Resolved',revision=revision+1,
        updated_at=now(),history=history || %s,
        auto_state=CASE WHEN auto_state='Verify creation in Zammad' THEN auto_state
        WHEN internal_ticket IS NULL THEN 'Recovered' ELSE 'Check recovery note' END
        WHERE id=%s AND status!='Resolved' AND revision=%s AND EXISTS (SELECT 1 FROM incident_rules r
            WHERE r.tenant=workspace_incidents.tenant AND r.revision=%s AND r.policy->>'enabled'='true')
        RETURNING id""",
        (history(note, "Resolved"), row["id"], row["revision"], rule_revision)).fetchone():
        return
    if not tid or not dest:
        return
    api, group, uid = dest
    ticket = api.call(f"tickets/{tid}")
    if not private_ticket(ticket, group, uid, row["id"]) or ticket["id"] != tid:
        return
    body = {"article": support.article(note, internal=True)}
    if policy.close:
        body["state"] = "closed"
    api.call(f"tickets/{tid}", "PUT", body)
    conn.execute("UPDATE workspace_incidents SET auto_state='Recovered' WHERE id=%s", (row["id"],))


def sync(conn, rule):
    policy = Policy(**rule["policy"])
    tenant = rule["tenant"]
    target = configured(tenant, {"role": "service"})
    if [target.endpoint, target.group_id] != rule["source"]:
        return "Zabbix source changed. Review and save settings."
    params = {"groupids": [target.group_id], "output": ["eventid", "name", "severity", "objectid", "suppressed"],
              "recent": False, "sortfield": "eventid", "sortorder": "DESC", "limit": 500}
    active = {}
    while True:
        page = zabbix.records(target, "problem.get", params)
        if any(int(p["eventid"]) > int(params["eventid_till"]) for p in page
               if "eventid_till" in params):
            raise ValueError("Repeated Zabbix page")
        active.update({str(p["eventid"]): p for p in page})
        if len(page) < 500:
            break
        last = int(page[-1]["eventid"])
        if last > int(params.get("eventid_till", last)):
            raise ValueError("Invalid Zabbix page")
        params["eventid_till"] = str(last-1)
    dest = None
    warning = ""
    if policy.tickets:
        try:
            config = support.configuration()
            if not config or config["endpoint"] != rule["destination"][0]:
                raise ValueError()
            candidate = destination(config, policy)
            if list(candidate[1:]) != rule["destination"][1:]:
                raise ValueError()
            dest = candidate
        except (HTTPException, ValueError):
            warning = " · Ticket writes paused. Review internal Zammad settings."
    for event, problem in active.items():
        level = int(problem["severity"])
        if level < policy.minimum or str(problem.get("suppressed")) != "0":
            continue
        conn.execute("""INSERT INTO workspace_incidents
            (tenant,customer,title,severity,event,history,auto_state,auto_source,trigger_ref)
            SELECT slug,name,%s,%s,%s,%s,'Pending',%s,%s FROM pilot_tenants WHERE slug=%s
            ON CONFLICT (tenant,event) DO NOTHING""",
            (problem["name"][:255], level, event, history("Detected by Zabbix", "New"),
             Jsonb(rule["source"]), str(problem["objectid"]), tenant))
    rows = conn.execute("""SELECT * FROM workspace_incidents WHERE tenant=%s AND auto_source=%s
        AND status!='Resolved' ORDER BY id""", (tenant, Jsonb(rule["source"]))).fetchall()
    busy = {str(p["objectid"]) for p in active.values()}
    missing = [r["event"] for r in rows if r["event"] not in active]
    recovered = set()
    if policy.resolve:
        for start in range(0, len(missing), 200):
            events = zabbix.records(target, "event.get", {"eventids": missing[start:start+200],
                "groupids": [target.group_id], "output": ["eventid", "r_eventid"]})
            recovered.update(str(e["eventid"]) for e in events if int(e.get("r_eventid") or 0)>0)
    for row in rows:
        event = row["event"]
        if event in recovered and row["trigger_ref"] not in busy:
            try:
                recover(conn, row, dest if row["binding"] == rule["destination"] else None,
                        policy, rule["revision"])
            except HTTPException as exc:
                log.warning("Verify recovery for incident %s (HTTP %s)", row["id"], exc.status_code)
        else:
            if row["recovery_at"]:
                conn.execute("UPDATE workspace_incidents SET recovery_at=NULL WHERE id=%s", (row["id"],))
            p = active.get(event)
            if (dest and row["auto_state"] == "Pending" and p and str(p.get("suppressed")) == "0"
                    and int(p["severity"]) >= policy.threshold):
                try:
                    create_private(conn, row, dest, rule["destination"], rule["revision"])
                except (HTTPException, ValueError) as exc:
                    log.warning("Verify internal ticket for incident %s (%s)", row["id"], type(exc).__name__)
    pending = conn.execute("""SELECT count(*) AS n FROM workspace_incidents WHERE tenant=%s
        AND auto_state IN ('Check recovery note','Verify creation in Zammad','Check monitoring tag')""",
        (tenant,)).fetchone()["n"]
    if pending:
        warning += f" · {pending} incident(s) need Zammad verification."
    return f"{len(active)} active Zabbix problems"+warning


def poll():
    with db.connect() as conn:
        conn.autocommit = True
        if not conn.execute("SELECT pg_try_advisory_lock(734131) AS locked").fetchone()["locked"]:
            return
        rules = conn.execute("""SELECT * FROM incident_rules WHERE policy->>'enabled'='true'
            AND (last_run IS NULL OR last_run < now()-interval '60 seconds')""").fetchall()
        for rule in rules:
            try:
                result = sync(conn, rule)
            except Exception as exc:
                result = "Sync failed. Check Zabbix, Zammad and incident history."
                log.warning("Incident sync failed for %s (%s)", rule["tenant"], type(exc).__name__)
            conn.execute("UPDATE incident_rules SET last_run=now(),result=%s WHERE tenant=%s AND revision=%s",
                         (result, rule["tenant"], rule["revision"]))


async def worker():
    while True:
        await asyncio.sleep(5)
        try:
            await asyncio.to_thread(poll)
        except Exception as exc:
            log.warning("Incident worker unavailable (%s)", type(exc).__name__)
