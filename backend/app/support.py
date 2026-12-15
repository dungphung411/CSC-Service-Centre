import re
from html.parser import HTMLParser

from fastapi import APIRouter, Depends, HTTPException, Query
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from . import connection_keys, workspace_db as db
from .workspace_api import actor, service, write_guard
from .zammad import Zammad, endpoint

router = APIRouter(prefix="/api/v1/workspace/support")
write = [Depends(write_guard)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Credentials(Input):
    url: str = Field(max_length=512)
    token: SecretStr | None = None
    allowHttp: bool = False


class Settings(Credentials):
    revision: int = Field(ge=0)
    mappings: dict[str, int]
    products: list[int] = Field(min_length=1)
    acknowledgement: str = Field(max_length=1000)
    notifications: bool


class Routing(Input):
    group: int = Field(gt=0)
    priority: int = Field(gt=0)


class Create(Routing):
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=16000)
    tenant: str | None = None
    email: str | None = Field(default=None, max_length=254)


class Reply(Input):
    body: str = Field(min_length=1, max_length=16000)
    internal: bool = False


def configuration():
    with db.connect() as conn:
        return conn.execute("SELECT * FROM support_configuration").fetchone()


def client(current, credentials=None):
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


@router.get("/settings", dependencies=[Depends(service)])
def settings():
    row = configuration()
    if not row:
        return {"revision": 0}
    return {"url": row["endpoint"], "catalog": row.get("catalog"), **{key: row[key] for key in (
        "revision", "mappings", "products", "notifications", "acknowledgement"
    )}}


def catalog(api):
    api.rows("tickets", per_page=1)
    api.rows("users/search", query="email:integration-check@example.invalid", per_page=1)
    return {"organizations": api.catalog("organizations"), "groups": api.catalog("groups"),
            "priorities": api.catalog("ticket_priorities")}


@router.post("/settings/test", dependencies=[*write, Depends(service)])
def test_settings(payload: Credentials):
    return catalog(client(configuration(), payload))


@router.put("/settings", dependencies=[*write, Depends(service)])
def save_settings(payload: Settings):
    api = client(configuration(), payload)
    options = catalog(api)
    orgs = set(payload.mappings.values())
    if len(orgs) != len(payload.mappings) or not orgs <= {o["id"] for o in options["organizations"]}:
        raise HTTPException(422, "Assign each active organization to at most one customer.")
    if not set(payload.products) <= {g["id"] for g in options["groups"]}:
        raise HTTPException(422, "Select active Zammad groups.")
    credential = connection_keys.protect("support", api.url, "zammad", api.token)
    with db.connect() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(734104)")
        row = conn.execute("SELECT revision FROM support_configuration").fetchone()
        if (row["revision"] if row else 0) != payload.revision:
            raise HTTPException(409, "Settings changed. Reload before saving.")
        tenants = conn.execute("SELECT slug FROM pilot_tenants").fetchall()
        if not set(payload.mappings) <= {t["slug"] for t in tenants}:
            raise HTTPException(422, "Unknown CSC customer.")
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
    return {"revision": payload.revision + 1, "url": api.url, "catalog": options}


def scope(user, row):
    if user["role"] == "service":
        return None
    org = row["mappings"].get(user["tenant"])
    if not org:
        raise HTTPException(403, "Your organization has not been linked. Contact CSC Service.")
    return org


def authorized(ticket, org):
    return org is None or ticket.get("organization_id") == org


def checked(api, ticket_id, org):
    ticket = api.call(f"tickets/{ticket_id}", expand="true")
    if not isinstance(ticket, dict) or ticket.get("id") != ticket_id or not authorized(ticket, org):
        raise HTTPException(404, "Ticket unavailable.")
    return ticket


def summary(ticket):
    return {key: ticket.get(key) for key in (
        "id", "number", "title", "organization", "group", "group_id", "priority",
        "priority_id", "state", "updated_at",
    )}


STATE_SEARCH = {
    "all": "", "open": "state.name:open", "new": "state.name:new",
    "pending": "state.name:pending*", "closed": "state.name:closed",
}


def queue(api, org, page, state="all"):
    params = {"page": page, "per_page": 30, "expand": "true",
              "sort_by": "updated_at", "order_by": "desc"}
    filters = [f"organization_id:{org}"] if org is not None else []
    if STATE_SEARCH[state]:
        filters.append(STATE_SEARCH[state])
    if filters:
        params["query"] = " AND ".join(filters)
    rows = api.rows("tickets/search" if filters else "tickets", **params)
    return [summary(ticket) for ticket in rows if authorized(ticket, org) and (
        state == "all" or str(ticket.get("state")).lower() == state or
        (state == "pending" and str(ticket.get("state")).lower().startswith("pending"))
    )]


@router.get("/customers/{tenant}/tickets", dependencies=[Depends(service)])
def customer_tickets(tenant: str):
    row = configuration()
    org = row and row["mappings"].get(tenant)
    if not org:
        raise HTTPException(404, "No Zammad organization linked.")
    return queue(client(row), org, 1)


@router.get("/tickets")
def tickets(page: int = Query(1, ge=1, le=10000), user=Depends(actor),
            state: str = "all", organization: int | None = Query(None, gt=0)):
    row = configuration()
    api = client(row)
    org = scope(user, row)
    if state not in STATE_SEARCH:
        raise HTTPException(422, "Invalid ticket state.")
    staff = org is None
    if organization is not None:
        if not staff:
            raise HTTPException(403, "Organization is set by your session.")
        org = organization
    groups = api.catalog("groups")
    return {"tickets": queue(api, org, page, state),
            "organizations": ((row.get("catalog") or {}).get("organizations")
                              or api.catalog("organizations")) if staff else [],
            "groups": [g for g in groups if g["id"] in row["products"]],
            "priorities": api.catalog("ticket_priorities"),
            "customers": list(row["mappings"]) if staff else []}


@router.get("/notifications", dependencies=[Depends(service)])
def notifications():
    row = configuration()
    if not row or not row["notifications"]:
        return []
    return queue(client(row), None, 1)


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag in ("br", "p", "div", "li"):
            self.parts.append("\n")


@router.get("/tickets/{ticket_id}")
def detail(ticket_id: int, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row)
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
        messages.append({"id": article["id"], "body": body, "date": article.get("created_at"),
                         "sender": article.get("sender"), "internal": article.get("internal", True)})
    progress = None
    if row.get("endpoint"):
        with db.connect() as conn:
            progress = conn.execute(
                """SELECT phase, changed_at FROM ticket_progress
                   WHERE endpoint=%s AND ticket_id=%s AND organization_id=%s""",
                (row["endpoint"], ticket_id, ticket.get("organization_id") or 0),
            ).fetchone()
    if not progress:
        public = [m for m in messages if not m["internal"] and m["sender"] in ("Agent", "System")]
        phase = "unanswered"
        if ticket.get("state") == "closed":
            phase = "resolved"
        elif public:
            phase = "automatic" if (row.get("acknowledgement") and
                                    public[-1]["body"].strip() == row["acknowledgement"].strip()) else "replied"
        progress = {"phase": phase}
    return {"ticket": summary(ticket), "messages": messages, "progress": progress}


class Phase(Input):
    phase: str = Field(pattern="^(unanswered|classified|automatic|forwarded|working|replied|resolved)$")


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
    if payload.group not in row["products"]:
        raise HTTPException(422, "Select a configured product line.")
    if payload.priority not in {p["id"] for p in api.catalog("ticket_priorities")}:
        raise HTTPException(422, "Select an active priority.")


def article(body, internal=False, customer=False):
    return {"body": body, "type": "note", "internal": internal, "content_type": "text/plain",
            "sender": "Customer" if customer else "Agent"}


@router.post("/tickets", dependencies=write, status_code=201)
def create(payload: Create, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row)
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
    ticket = api.call("tickets", "POST", {
        "title": payload.title, "group_id": payload.group, "priority_id": payload.priority,
        "organization_id": org, "customer_id": matches[0]["id"],
        "article": article(payload.body, customer=True),
    })
    if not isinstance(ticket, dict) or not authorized(ticket, org) or not isinstance(ticket.get("id"), int):
        raise HTTPException(502, "Check ticket creation and organization in Zammad before retrying.")
    warning = ""
    if row["acknowledgement"]:
        try:
            api.call("ticket_articles", "POST", {
                "ticket_id": ticket["id"], **article(row["acknowledgement"]),
            })
        except HTTPException:
            warning = "Ticket created. Check automatic acknowledgement in Zammad."
    return {"id": ticket["id"], "warning": warning}


@router.post("/tickets/{ticket_id}/reply", dependencies=write)
def reply(ticket_id: int, payload: Reply, user=Depends(actor)):
    row = configuration()
    api = client(row)
    org = scope(user, row)
    if org and payload.internal:
        raise HTTPException(403, "Internal notes require CSC Service.")
    checked(api, ticket_id, org)
    api.call("ticket_articles", "POST", {
        "ticket_id": ticket_id, **article(payload.body, payload.internal, org is not None),
    })
    return {"id": ticket_id}


@router.put("/tickets/{ticket_id}", dependencies=[*write, Depends(service)])
def route_ticket(ticket_id: int, payload: Routing):
    row = configuration()
    api = client(row)
    validate_route(api, row, payload)
    checked(api, ticket_id, None)
    api.call(f"tickets/{ticket_id}", "PUT", {
        "group_id": payload.group, "priority_id": payload.priority,
    })
    return {"id": ticket_id}
