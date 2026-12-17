from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore
import re
from datetime import datetime

from fastapi import HTTPException


def state_key(name):
    return re.sub(r"[ _-]+", " ", str(name).strip().casefold())


HIDDEN = {"merge", "merged", "pending close", "pending closed"}


def customer_followup(ticket):
    # A later inbound contact after an agent response. Never infer from owner or updated_at.
    try:
        customer = datetime.fromisoformat(ticket["last_contact_customer_at"])
        agent = datetime.fromisoformat(ticket["last_contact_agent_at"])
        return customer > agent
    except (KeyError, TypeError, ValueError):
        return False


def display_lines(groups, styles):
    lines = []
    for group in groups:
        style = styles.get(str(group["id"]), {})
        if not style.get("hidden"):
            lines.append({**group, **style, "name": style.get("label") or group["name"]})
    return sorted(lines, key=lambda item: item.get("order", 0))


def summary(ticket):
    result = {key: ticket.get(key) for key in (
        "id", "number", "title", "organization", "group", "group_id", "priority",
        "priority_id", "state", "updated_at", "created_at", "organization_id",
    )}
    key = state_key(result["state"])
    if key not in HIDDEN and key != "closed":
        result["customerReplied"] = customer_followup(ticket)
        result["escalationAt"] = ticket.get("escalation_at")
    if key in {"new", "open"}:
        result["state"] = "New" if key == "new" else ("Processing" if ticket.get("first_response_at") else "Awaiting reply")
    elif key in HIDDEN:
        result["state"] = ""
    return result


STATE_SEARCH = {
    "all": "", "open": "state.name:open", "new": "state.name:new",
    "pending": "state.name:pending*", "closed": "state.name:closed",
}


def line_filters(user, group, tag):
    if (group is not None or tag) and user["role"] != "service":
        raise HTTPException(403, "Product filters require CSC Service.")
    filters = []
    if group is not None:
        filters.append(f"group_id:{group}")
    if tag:
        if not re.fullmatch(r"[\w][\w .-]{0,63}", tag):
            raise HTTPException(422, "Use letters, numbers, spaces, dots, underscores or hyphens in tags.")
        filters.append(f'tags:"{tag}"')
    return filters


def count_states(api, states, org, extra, lines):
    result = {}
    metrics = [("new", "new"), ("open", "processing"), ("open", "open")]
    if not lines:
        metrics.append(("closed", "closed"))
    for name, label in metrics:
        if name not in states:
            result[label] = None
            continue
        query = f"state_id:{states[name]}"
        if org is not None:
            query = f"organization_id:{org} AND " + query
        if label == "processing":
            query += " AND first_response_at:[* TO *]"
        query = " AND ".join([query, *extra])
        response = api.call("tickets/search", query=query, only_total_count="true")
        count = response.get("total_count") if isinstance(response, dict) else None
        if type(count) is not int or count < 0:
            raise HTTPException(502, "Zammad did not return a valid ticket count.")
        result[label] = count
    return result


# Bound aggregate pressure from simultaneous dashboards within one API process.
_line_slots = BoundedSemaphore(4)


def line_counts(api, states, org, filters):
    def read_line(gid):
        if not _line_slots.acquire(timeout=2):
            return gid, None
        try:
            return gid, count_states(api, states, org, filters[gid], True)
        except HTTPException as exc:
            if exc.status_code < 500:
                raise
            return gid, None
        finally:
            _line_slots.release()

    with ThreadPoolExecutor(max_workers=2) as pool:
        return dict(pool.map(read_line, filters))
