import re

from .support_models import (AccessChange, Create, Credentials, Input as Input, MappingChanges,
                             Phase, Reply, Routing, Settings)
from .support_mail import PlainText, attachments, customer_cc, requester_email, ticket_files
from .support_metrics import (count_states, line_counts, HIDDEN, STATE_SEARCH, customer_followup as customer_followup,
                              display_lines, line_filters, state_key, summary)
from fastapi import APIRouter, Response, Depends, HTTPException, Query
from psycopg.types.json import Jsonb

from . import connection_keys, workspace_db as db
from .workspace_api import actor, service, write_guard
from .zammad import Zammad, endpoint

router = APIRouter(prefix="/api/v1/workspace/support")
write = [Depends(write_guard)]


def support_admin(user=Depends(service)):
    if not user.get("support_admin"):
        raise HTTPException(403, "Zammad settings require a CSC support administrator.")
    return user


def service_accounts(conn):
    return conn.execute(
        "SELECT email, support_admin FROM pilot_users WHERE role='service' ORDER BY email"
    ).fetchall()


def access_state(conn, email):
    accounts = service_accounts(conn)
    admins = {item["email"] for item in accounts if item["support_admin"]}
    if admins and email not in admins:
        return {"mode": "restricted", "accounts": []}
    vote = None
    if not admins:
        vote = conn.execute(
            "SELECT candidate FROM support_admin_votes WHERE voter=%s", (email,)
        ).fetchone()
    return {"mode": "admin" if admins else "setup", "accounts": accounts,
            "candidate": vote and vote["candidate"]}


@router.get("/access")
def access(user=Depends(service)):
    with db.connect() as conn:
        return access_state(conn, user["email"])


def change_access(conn, email, payload):
    conn.execute("SELECT pg_advisory_xact_lock(734104)")
    conn.execute("LOCK TABLE pilot_users IN SHARE ROW EXCLUSIVE MODE")
    accounts = service_accounts(conn)
    staff = {item["email"] for item in accounts}
    admins = {item["email"] for item in accounts if item["support_admin"]}
    target = payload.email
    action = payload.action
    if email not in staff or (admins and email not in admins):
        raise HTTPException(403, "Only Zammad administrators can manage access.")
    if target not in staff:
        raise HTTPException(422, "Select a CSC Service account.")
    if not admins:
        if action != "nominate":
            raise HTTPException(403, "Complete initial administrator selection first.")
        conn.execute(
            """INSERT INTO support_admin_votes(voter,candidate) VALUES (%s,%s)
               ON CONFLICT(voter) DO UPDATE SET candidate=EXCLUDED.candidate""", (email, target),
        )
        votes = conn.execute(
            "SELECT voter FROM support_admin_votes WHERE candidate=%s", (target,)
        ).fetchall()
        if staff <= {item["voter"] for item in votes}:
            action = "initial_grant"
            conn.execute("DELETE FROM support_admin_votes")
    elif action == "nominate":
        raise HTTPException(409, "Administrator already selected. Refresh access.")
    elif action == "revoke" and admins == {target}:
        raise HTTPException(409, "Grant another administrator access first.")
    if action != "nominate":
        conn.execute(
            "UPDATE pilot_users SET support_admin=%s WHERE email=%s AND role='service'",
            (action != "revoke", target),
        )
    conn.execute(
        "INSERT INTO support_access_audit(actor,target,action) VALUES (%s,%s,%s)",
        (email, target, action),
    )


@router.put("/access", dependencies=write)
def update_access(payload: AccessChange, user=Depends(service)):
    with db.connect() as conn:
        change_access(conn, user["email"], payload)
        return access_state(conn, user["email"])


def configuration():
    with db.connect() as conn:
        return conn.execute("SELECT * FROM support_configuration").fetchone()


def client(current, credentials=None):
    if current and not credentials and not current.get("enabled", True):
        raise HTTPException(409, "Zammad integration disabled.")
    if credentials:
        url = endpoint(credentials.url, credentials.allowHttp)
        if credentials.token is not None:
            token = credentials.token.get_secret_value().strip()
            if not re.fullmatch(r"[!-~]{1,512}", token):
                raise HTTPException(422, "Enter a valid API token.")
            return Zammad(url, token)
        if not current or current["endpoint"] != url:
            raise HTTPException(422, "Enter a token for this server.")
    if not current:
        raise HTTPException(409, "CSC Service must connect Zammad in Settings first.")
    url = current["endpoint"]
    return Zammad(url, connection_keys.recover("support", url, "zammad", current["credential"]))


@router.get("/settings", dependencies=[Depends(support_admin)])
def settings():
    row = configuration()
    if not row:
        return {"revision": 0}
    return {"url": row["endpoint"], "styles": row.get("line_styles", {}), "catalog": row.get("catalog"), **{key: row[key] for key in (
        "name", "enabled", "revision", "mappings", "products", "notifications", "acknowledgement"
    )}}


def catalog(api):
    api.rows("tickets", per_page=1)
    api.rows("users/search", query="email:integration-check@example.invalid", per_page=1)
    return {"organizations": api.catalog("organizations"), "groups": api.catalog("groups"),
            "priorities": api.catalog("ticket_priorities")}


@router.post("/settings/test", dependencies=[*write, Depends(support_admin)])
def test_settings(payload: Credentials):
    return catalog(client(configuration(), payload))


def validate_and_audit(conn, row, url, options, mappings, revision, admin):
    if len(set(mappings.values())) != len(mappings):
        raise HTTPException(422, "Duplicate organization.")
    previous = row["mappings"] if row else {}
    if row and row["endpoint"] != url and mappings:
        raise HTTPException(409, "Save the new server without mappings first.")
    active = {o["id"] for o in options["organizations"] if o.get("active", True)}
    if any(org not in active and previous.get(slug) != org for slug, org in mappings.items()):
        raise HTTPException(422, "Only active organizations can be linked.")
    if previous != mappings:
        conn.execute(
            """INSERT INTO support_mapping_audit
            (revision, actor, old_endpoint, new_endpoint, previous, current_mappings)
            VALUES (%s,%s,%s,%s,%s,%s)""",
            (revision + 1, admin["email"], row and row["endpoint"], url,
             Jsonb(previous), Jsonb(mappings)),
        )
    tenants = conn.execute("SELECT slug FROM pilot_tenants").fetchall()
    if not set(mappings) <= {t["slug"] for t in tenants}:
        raise HTTPException(422, "Unknown CSC customer.")


@router.put("/settings/mappings", dependencies=write)
def save_mappings(payload: MappingChanges, admin=Depends(support_admin)):
    current = configuration()
    if not current or current["revision"] != payload.revision:
        raise HTTPException(409, "Settings changed. Reload before saving.")
    # Revocations must remain possible during a provider outage.
    additions = any(current["mappings"].get(k) != v for k, v in payload.mappings.items())
    cached = current.get("catalog")
    options = dict(cached) if isinstance(cached, dict) else {}
    if additions:
        api = client(current)
        options["organizations"] = api.catalog("organizations")
        if not isinstance(options.get("groups"), list):
            options["groups"] = api.catalog("groups")
        if not isinstance(options.get("priorities"), list):
            options["priorities"] = api.catalog("ticket_priorities")
    else:
        options.setdefault("organizations", [])
    with db.connect() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(734104)")
        row = conn.execute("SELECT revision, mappings, endpoint FROM support_configuration").fetchone()
        if not row or row["revision"] != payload.revision:
            raise HTTPException(409, "Settings changed. Reload before saving.")
        validate_and_audit(conn, row, row["endpoint"], options, payload.mappings, payload.revision, admin)
        conn.execute(
            """UPDATE support_configuration SET mappings=%s, revision=revision+1,
               catalog=CASE WHEN %s THEN %s ELSE catalog END""",
            (Jsonb(payload.mappings), additions, Jsonb(options)),
        )
    return {"revision": payload.revision + 1}


@router.put("/settings", dependencies=[*write, Depends(support_admin)])
def save_settings(payload: Settings, admin=Depends(support_admin)):
    api = client(configuration(), payload)
    options = catalog(api)
    orgs = set(payload.mappings.values())
    if len(orgs) != len(payload.mappings):
        raise HTTPException(422, "Assign each active organization to at most one customer.")
    if not set(payload.products) <= {g["id"] for g in options["groups"]}:
        raise HTTPException(422, "Select active Zammad groups.")
    credential = connection_keys.protect("support", api.url, "zammad", api.token)
    with db.connect() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(734104)")
        row = conn.execute("SELECT revision, mappings, endpoint FROM support_configuration").fetchone()
        if (row["revision"] if row else 0) != payload.revision:
            raise HTTPException(409, "Settings changed. Reload before saving.")
        validate_and_audit(conn, row, api.url, options, payload.mappings, payload.revision, admin)
        conn.execute(
            """INSERT INTO support_configuration
               (endpoint, credential, mappings, products, acknowledgement, notifications, revision, catalog)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (singleton) DO UPDATE SET
               endpoint=EXCLUDED.endpoint, credential=EXCLUDED.credential, mappings=EXCLUDED.mappings,
               products=EXCLUDED.products, acknowledgement=EXCLUDED.acknowledgement,
               notifications=EXCLUDED.notifications, revision=EXCLUDED.revision, catalog=EXCLUDED.catalog""",
            (api.url, credential, Jsonb(payload.mappings), Jsonb(payload.products),
             payload.acknowledgement, payload.notifications, payload.revision + 1, Jsonb(options)),
        )
        if row and row["endpoint"] != api.url:
            conn.execute("""UPDATE support_configuration SET hook_enabled=false, hook_key=NULL,
                            hook_generation=hook_generation+1""")
        styles = {str(k): v.model_dump() for k, v in payload.styles.items()}
        conn.execute("UPDATE support_configuration SET name=%s, enabled=%s, line_styles=%s",
                     (payload.name, payload.enabled, Jsonb(styles)))
    return {"revision": payload.revision + 1, "url": api.url, "catalog": options}


def scope(user, row, api):
    if user["role"] == "service":
        return None
    org = row["mappings"].get(user["tenant"])
    if not org:
        raise HTTPException(403, "Support service has not been configured for your organization. Please contact CSC administrators.")
    record = api.organization(org)
    if not isinstance(record, dict) or record.get("id") != org or record.get("active") is not True:
        raise HTTPException(403, "Organization unavailable. Please contact CSC administrators.")
    return org


INTERNAL_GROUP = "CSC Internal Monitoring"


def internal_ticket(ticket):
    return (ticket.get("group") == INTERNAL_GROUP or ticket.get("csc_private") is True
            or str(ticket.get("title")).startswith("[CSC-INTERNAL]"))


def mark_internal(api, tickets):
    ids = [t.get("id") for t in tickets if isinstance(t, dict) and type(t.get("id")) is int]
    if not ids or not isinstance(api.url, str):
        return
    with db.connect() as conn:
        private = {r["internal_ticket"] for r in conn.execute(
            "SELECT internal_ticket FROM workspace_incidents WHERE internal_ticket=ANY(%s) AND binding->>0=%s",
            (ids, api.url)).fetchall()}
    for ticket in tickets:
        if ticket.get("id") in private:
            ticket["csc_private"] = True


def authorized(ticket, org):
    return org is None or (ticket.get("organization_id") == org and not internal_ticket(ticket))


def checked(api, ticket_id, org):
    ticket = api.call(f"tickets/{ticket_id}", expand="true")
    mark_internal(api, [ticket])
    if not isinstance(ticket, dict) or ticket.get("id") != ticket_id or not authorized(ticket, org):
        raise HTTPException(404, "Ticket unavailable.")
    return ticket


def queue(api, org, page, state="all", hidden=(), active=(), group=None, extra=()):
    params = {"page": page, "per_page": 30, "expand": "true",
              "sort_by": "updated_at", "order_by": "desc"}
    filters = [f"organization_id:{org}"] if org is not None else []
    filters.extend(extra)
    if state == "active":
        if not active:
            raise HTTPException(502, "No active New or Open states found in Zammad.")
        filters.append("(" + " OR ".join(f"state_id:{i}" for i in active) + ")")
    elif state.isdecimal():
        filters.append(f"state_id:{int(state)}")
    elif STATE_SEARCH[state]:
        filters.append(STATE_SEARCH[state])
    if hidden and state in ("all", "pending"):
        filters.append("NOT (" + " OR ".join(f"state_id:{i}" for i in hidden) + ")")
    if filters:
        params["query"] = " AND ".join(filters)
    rows = api.rows("tickets/search" if filters else "tickets", **params)
    if org is not None:
        mark_internal(api, rows)
    return [summary(ticket) for ticket in rows if authorized(ticket, org)
            and (group is None or ticket.get("group_id") == group)
            and state_key(ticket.get("state")) not in HIDDEN and (
        (state == "active" and ticket.get("state_id") in active) or
        state == "all" or (state.isdecimal() and str(ticket.get("state_id")) == state)
        or str(ticket.get("state")).lower() == state or
        (state == "pending" and str(ticket.get("state")).lower().startswith("pending"))
    )]


@router.get("/customers/{tenant}/integration", dependencies=[Depends(service)])
def customer_integration(tenant: str):
    row = configuration()
    org = row and row["mappings"].get(tenant)
    if not org:
        return {"status": "Unlinked"}
    result = {"name": row["name"], "organizationId": org}
    if not row["enabled"]:
        return {**result, "status": "Disabled"}
    try:
        record = client(row).organization(org)
    except HTTPException as exc:
        return {**result, "status": "Invalid mapping" if exc.status_code == 404 else "Connection error"}
    if not isinstance(record, dict) or record.get("id") != org or record.get("active") is not True:
        return {**result, "status": "Invalid mapping"}
    return {**result, "status": "Linked", "organization": record.get("name")}


@router.get("/customers/{tenant}/tickets", dependencies=[Depends(service)])
def customer_tickets(tenant: str):
    row = configuration()
    org = row and row["mappings"].get(tenant)
    if not org:
        raise HTTPException(404, "No Zammad organization linked.")
    return queue(client(row), org, 1)


def ticket_scope(user, row, api, organization):
    org = scope(user, row, api)
    if organization is None:
        return org
    if org is not None:
        raise HTTPException(403, "Organization is set by your session.")
    if organization not in row["mappings"].values():
        raise HTTPException(409, "Customer mapping changed. Refresh the customer list.")
    return organization


@router.get("/overview")
def ticket_overview(user=Depends(actor), organization: int | None = Query(None, gt=0),
                    group: int | None = Query(None, gt=0), tag: str = "", lines: bool = False):
    extra = line_filters(user, group, tag.strip())
    row = configuration()
    api = client(row)
    org = ticket_scope(user, row, api, organization)
    states = {state_key(item["name"]): item["id"] for item in api.catalog("ticket_states")}
    return count_states(api, states, org, extra, lines)


@router.get("/overview/lines")
def line_overviews(groups: str = Query(min_length=1, max_length=83),
                   organization: int | None = Query(None, gt=0), tag: str = "",
                   user=Depends(service)):
    if not re.fullmatch(r"[1-9][0-9]{0,19}(?:,[1-9][0-9]{0,19}){0,3}", groups):
        raise HTTPException(422, "Select up to four product groups.")
    ids = list(dict.fromkeys(map(int, groups.split(","))))
    filters = {gid: line_filters(user, gid, tag.strip()) for gid in ids}
    row = configuration()
    api = client(row)
    org = ticket_scope(user, row, api, organization)
    states = {state_key(item["name"]): item["id"] for item in api.catalog("ticket_states")}
    return line_counts(api, states, org, filters)


def product_options(row, groups):
    configured = {str(i) for i in row.get("products") or []}
    groups = [g for g in groups if g["name"] != INTERNAL_GROUP]
    selected = [g for g in groups if str(g["id"]) in configured]
    if not selected:
        selected = [g for g in groups if re.fullmatch(
            r"(?:\d+\s+)?(?:Proxmox|Cloudian|Supermicro|Infortrend|CSC Service Desk)", g["name"], re.I)]
    # Dashboard visibility and ticket creation permissions are independent.
    styles = row.get("line_styles") or {}
    return [{"id": g["id"], "name": styles.get(str(g["id"]), {}).get("label") or g["name"]}
            for g in selected]


@router.get("/requesters", dependencies=[Depends(service)])
def requesters(tenant: str):
    row = configuration()
    org = row["mappings"].get(tenant)
    if not org:
        raise HTTPException(404, "Customer not linked.")
    people = client(row).rows("users/search", query=f"organization_id:{org}", per_page=100)
    return sorted({u["email"] for u in people if u.get("active") is True
                   and u.get("organization_id") == org and u.get("email")})


@router.get("/tickets")
def tickets(page: int = Query(1, ge=1, le=10000), user=Depends(actor),
            state: str = "all", organization: int | None = Query(None, gt=0),
            group: int | None = Query(None, gt=0), tag: str = ""):
    extra = line_filters(user, group, tag.strip())
    row = configuration()
    api = client(row)
    org = ticket_scope(user, row, api, organization)
    catalog = api.catalog("ticket_states")
    hidden = [item["id"] for item in catalog if state_key(item["name"]) in HIDDEN]
    states = [item for item in catalog if item["id"] not in hidden]
    if state == "default":
        state = next((str(item["id"]) for item in states if item["name"].casefold() == "open"), "all")
    if state != "active" and state not in STATE_SEARCH and state not in {str(item["id"]) for item in states}:
        raise HTTPException(422, "Invalid ticket state.")
    staff = user["role"] == "service"
    active = [item["id"] for item in states if state_key(item["name"]) in {"new", "open"}]
    states = [{**item, "name": "Processing"} if state_key(item["name"]) == "open" else item
              for item in states]
    if any(str(item["id"]) == state and item["name"] == "Processing" for item in states):
        extra.append("first_response_at:[* TO *]")
    groups = api.catalog("groups")
    return {"server": row.get("endpoint") if staff else None,
            "mappings": row["mappings"] if staff else {},
            "lines": display_lines(groups, row.get("line_styles", {})) if staff else [],
            "tickets": queue(api, org, page, state, hidden, active, group, extra),
            "states": states, "selectedState": state,
            "groups": product_options(row, groups),
            "priorities": api.catalog("ticket_priorities"),
            "customers": list(row["mappings"]) if staff else []}


@router.get("/notifications", dependencies=[Depends(service)])
def notifications():
    row = configuration()
    if not row or not row.get("enabled", True) or not row["notifications"]:
        return []
    return queue(client(row), None, 1)


@router.get("/tickets/{ticket_id}/articles/{article_id}/attachments/{file_id}")
def download(ticket_id: int, article_id: int, file_id: int, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row, api)
    checked(api, ticket_id, org)
    article = api.call(f"ticket_articles/{article_id}")
    if (not isinstance(article, dict) or article.get("ticket_id") != ticket_id
            or article.get("id") != article_id or (org is not None and article.get("internal") is not False)
            or file_id not in {item["id"] for item in attachments(article)}):
        raise HTTPException(404, "Attachment unavailable.")
    data = api.call(f"ticket_attachment/{ticket_id}/{article_id}/{file_id}", binary=True)
    return Response(data, media_type="application/octet-stream", headers={
        "Content-Disposition": "attachment", "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/tickets/{ticket_id}")
def detail(ticket_id: int, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row, api)
    ticket = checked(api, ticket_id, org)
    articles = api.rows(f"ticket_articles/by_ticket/{ticket_id}", expand="true", per_page=100)
    messages = []
    for article in articles:
        if article.get("ticket_id") != ticket_id:
            continue
        if org is not None and article.get("internal") is not False:
            continue
        body = article.get("body") or ""
        if "html" in str(article.get("content_type")):
            parser = PlainText()
            parser.feed(body)
            body = "".join(parser.parts)
        kind = str(article.get("type") or "").lower()
        automatic = article.get("sender") == "System" and kind == "email"
        messages.append({"kind": kind, "automatic": automatic,
                         "subject": article.get("subject") if automatic else None,
                         "to": article.get("to") if automatic and org is None else None,
                         "attachments": attachments(article), "id": article["id"], "body": body, "date": article.get("created_at"),
                         "sender": article.get("sender"), "internal": article.get("internal", True)})
    messages.sort(key=lambda m: (m["date"] or "", m["id"]))
    result = summary(ticket)
    if len(articles) < 100 and state_key(ticket.get("state")) not in HIDDEN | {"closed"}:
        thread = [m for m in messages if not m["internal"] and m["sender"] in ("Customer", "Agent")
                  and not (m["sender"] == "Agent" and m["body"] == row.get("acknowledgement"))]
        thread.sort(key=lambda m: (m["date"] or "", m["id"]))
        result["customerReplied"] = len(thread) > 1 and thread[-1]["sender"] == "Customer"
    if internal_ticket(ticket):
        return {"ticket": result, "messages": messages, "private": True, "cc": []}
    recipient = requester_email(api, ticket) if org is None else None
    exclude = user["email"] if org is not None else recipient
    return {"ticket": result, "messages": messages, "recipient": recipient,
            "cc": customer_cc(articles, ticket_id, exclude, portal=org is not None)}


@router.put("/tickets/{ticket_id}/phase", dependencies=[*write, Depends(service)])
def update_phase(ticket_id: int, payload: Phase):
    row = configuration()
    ticket = checked(client(row), ticket_id, None)
    with db.connect() as conn:
        conn.execute(
            """INSERT INTO ticket_progress(endpoint, ticket_id, organization_id, phase)
               VALUES (%s, %s, %s, %s) ON CONFLICT(endpoint, ticket_id, organization_id)
               DO UPDATE SET phase=EXCLUDED.phase, changed_at=now()""",
            (row["endpoint"], ticket_id, ticket.get("organization_id") or 0, payload.phase),
        )
    return {"id": ticket_id}


def validate_route(api, row, payload):
    if payload.group not in {g["id"] for g in product_options(row, api.catalog("groups"))}:
        raise HTTPException(422, "Select a configured product line.")
    if payload.priority not in {p["id"] for p in api.catalog("ticket_priorities")}:
        raise HTTPException(422, "Select an active priority.")


def article(body, internal=False, customer=False):
    return {"body": body, "type": "web" if customer else "note", "internal": internal, "content_type": "text/plain",
            "sender": "Customer" if customer else "Agent"}


@router.post("/tickets", dependencies=write, status_code=201)
def create(payload: Create, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row, api)
    customer = org is not None
    if customer and (payload.tenant or payload.email):
        raise HTTPException(403, "Customer scope is set by the session.")
    if not customer:
        org = row["mappings"].get(payload.tenant)
    email = user["email"] if customer else payload.email
    if not org or not email or not re.fullmatch(r"[\w.+-]+@[\w.-]+", email):
        raise HTTPException(422, "Select a linked customer and an email in that organization.")
    validate_route(api, row, payload)
    users = api.rows("users/search", query=f'email:"{email}"', per_page=10)
    matches = [u for u in users if (u.get("email") or "").lower() == email.lower()
               and u.get("organization_id") == org and u.get("active") is True]
    if len(matches) != 1:
        raise HTTPException(422, "Check the active Zammad user email and primary organization.")
    first = article(payload.body, customer=True)
    if payload.notifyIncident:
        if customer:
            raise HTTPException(403, "Only CSC Service can notify customers.")
        with db.connect() as conn:
            record = conn.execute("SELECT tenant,ticket FROM workspace_incidents WHERE id=%s",
                                  (payload.notifyIncident,)).fetchone()
        if not record or record["tenant"] != payload.tenant or record["ticket"]:
            raise HTTPException(409, "Review the incident and its customer before sending.")
        first.update(type="email", sender="Agent", to=email, subject=payload.title)
    if payload.attachments:
        first["attachments"] = ticket_files(payload.attachments)
    ticket = api.call("tickets", "POST", {
        "title": payload.title, "group_id": payload.group, "priority_id": payload.priority,
        "organization_id": org, "customer_id": matches[0]["id"],
        "article": first,
    })
    if not isinstance(ticket, dict) or not authorized(ticket, org) or not isinstance(ticket.get("id"), int):
        raise HTTPException(502, "Check ticket creation and organization in Zammad before retrying.")
    # Zammad handles acknowledgement and group notifications for customer web articles.
    return {"id": ticket["id"], "warning": ""}


@router.post("/tickets/{ticket_id}/reply", dependencies=write)
def reply(ticket_id: int, payload: Reply, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row, api)
    if org and payload.internal:
        raise HTTPException(403, "Internal notes require CSC Service.")
    ticket = checked(api, ticket_id, org)
    if internal_ticket(ticket) and not payload.internal:
        raise HTTPException(403, "Private monitoring ticket. Use Notify customer on the incident.")
    message = article(payload.body, payload.internal, org is not None)
    if org is None and not payload.internal:
        recipient = requester_email(api, ticket)
        if not recipient or recipient != payload.recipient:
            raise HTTPException(409, "Requester email unavailable or changed. Refresh and verify before sending.")
        message.update(type="email", to=recipient, subject=ticket.get("title") or f"Ticket {ticket_id}")
        if payload.cc:
            articles = api.rows(f"ticket_articles/by_ticket/{ticket_id}", expand="true", per_page=100)
            allowed = customer_cc(articles, ticket_id, recipient)
            if not set(payload.cc).issubset(allowed):
                raise HTTPException(409, "CC list changed. Refresh and verify recipients.")
            message["cc"] = ", ".join(dict.fromkeys(payload.cc))
    elif org is not None and payload.cc and payload.recipient is None:
        articles = api.rows(f"ticket_articles/by_ticket/{ticket_id}", expand="true", per_page=100)
        allowed = customer_cc(articles, ticket_id, user["email"], portal=True)
        if not set(payload.cc).issubset(allowed):
            raise HTTPException(409, "CC list changed. Refresh and verify recipients.")
    elif payload.recipient is not None or payload.cc:
        raise HTTPException(422, "Recipient only applies to service email replies.")
    if payload.attachments:
        message["attachments"] = ticket_files(payload.attachments)
    api.call("ticket_articles", "POST", {"ticket_id": ticket_id, **message})
    if org is not None and payload.cc:
        # A customer web article records the reply. A separate outbound email
        # copies participants without creating another public agent response.
        recipients = list(dict.fromkeys(payload.cc))
        copy = {"ticket_id": ticket_id, "type": "email", "sender": "Agent", "internal": True,
                "to": recipients[0], "content_type": "text/plain",
                "subject": f"Customer reply - Ticket {ticket.get('number') or ticket_id}",
                "body": "Customer message via CSC Customer Portal:\n\n" + payload.body}
        if len(recipients) > 1:
            copy["cc"] = ", ".join(recipients[1:])
        if payload.attachments:
            copy["attachments"] = message["attachments"]
        try:
            api.call("ticket_articles", "POST", copy)
        except HTTPException:
            return {"id": ticket_id, "warning": "Reply posted to CSC. Email copies unconfirmed. "
                    "Contact CSC before resending."}
    return {"id": ticket_id}


@router.put("/tickets/{ticket_id}", dependencies=[*write, Depends(service)])
def route_ticket(ticket_id: int, payload: Routing):
    row = configuration()
    api = client(row)
    validate_route(api, row, payload)
    if internal_ticket(checked(api, ticket_id, None)):
        raise HTTPException(403, "Monitoring group is locked.")
    api.call(f"tickets/{ticket_id}", "PUT", {
        "group_id": payload.group, "priority_id": payload.priority,
    })
    return {"id": ticket_id}
