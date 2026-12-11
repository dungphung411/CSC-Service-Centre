import ipaddress
import json
import math
import os
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from fastapi import HTTPException


class DisableRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def approved_endpoint(endpoint: str) -> str:
    endpoint = endpoint.strip()
    if endpoint != os.getenv("CSC_ZABBIX_ALLOWED_URL", "").strip() or not endpoint:
        raise HTTPException(400, "Endpoint must match the approved Zabbix API URL.")
    try:
        parts = urlsplit(endpoint)
        if not parts.hostname or parts.username or parts.password or parts.query or parts.fragment:
            raise ValueError
        if not parts.path.endswith("/api_jsonrpc.php") or parts.port == 0:
            raise ValueError
        if parts.scheme == "http" and os.getenv("CSC_ZABBIX_ALLOW_HTTP") == "1":
            address = ipaddress.ip_address(parts.hostname)
            if not any(address in ipaddress.ip_network(network) for network in (
                "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"
            )):
                raise ValueError
        elif parts.scheme != "https":
            raise ValueError
    except ValueError as error:
        raise HTTPException(
            400, "Use an HTTPS Zabbix API URL or an explicitly approved private IPv4 HTTP lab."
        ) from error
    return endpoint


def verify_target(tenant: str, endpoint: str, group: str) -> str:
    if tenant != os.getenv("CSC_ZABBIX_TENANT_SLUG") or group != os.getenv("CSC_ZABBIX_GROUP_ID"):
        raise HTTPException(403, "This tenant or host group is outside the configured pilot scope.")
    return approved_endpoint(endpoint)


def rpc(endpoint: str, method: str, params: dict | list, *, authenticated: bool = True):
    headers = {"Content-Type": "application/json-rpc"}
    if authenticated:
        token = os.getenv("CSC_ZABBIX_API_TOKEN")
        if not token:
            raise HTTPException(503, "Configure the Zabbix read-only API token on the backend.")
        headers["Authorization"] = "Bearer " + token
    body = json.dumps({"jsonrpc": "2.0", "method": method, "params": params, "id": 1})
    request = Request(endpoint, data=body.encode(), headers=headers)
    try:
        with build_opener(ProxyHandler({}), DisableRedirects()).open(request, timeout=8) as response:
            raw = response.read(2_000_001)
        if len(raw) > 2_000_000:
            raise ValueError("oversized response")
        payload = json.loads(raw)
        if not isinstance(payload, dict) or payload.get("id") != 1 or "result" not in payload:
            raise ValueError("invalid Zabbix response")
        return payload["result"]
    except (OSError, ValueError) as error:
        raise HTTPException(
            502, "Zabbix request failed. Check network, TLS, token permissions and the host group."
        ) from error


def records(endpoint: str, method: str, params: dict) -> list[dict]:
    result = rpc(endpoint, method, params)
    if not isinstance(result, list) or not all(isinstance(item, dict) for item in result):
        raise HTTPException(502, "Unexpected Zabbix response.")
    return result


def list_hosts(endpoint: str, group: str, host_id: str | None = None):
    params = {
        "groupids": [group],
        "output": ["hostid", "host", "name", "status"],
        "selectInterfaces": ["type", "main", "available"],
        "limit": 101,
        "sortfield": "host",
    }
    if host_id:
        params["hostids"] = [host_id]
    hosts = records(endpoint, "host.get", params)
    if len(hosts) > 100:
        raise HTTPException(422, "Use a pilot host group with at most 100 visible hosts.")
    return [
        {
            "id": str(host["hostid"]),
            "name": str(host.get("name") or host["host"]),
            "hostname": str(host["host"]),
            "status": host_status(host),
        }
        for host in hosts if "hostid" in host and "host" in host
    ]


def host_status(host: dict) -> str:
    if str(host.get("status")) == "1":
        return "Disabled"
    agent = next(
        (item for item in host.get("interfaces", []) if isinstance(item, dict)
         and str(item.get("type")) == "1" and str(item.get("main")) == "1"),
        {},
    )
    return {"1": "Available", "2": "Unavailable"}.get(str(agent.get("available")), "Unknown")


def list_items(endpoint: str, group: str, host_id: str, item_id: str | None = None):
    if not list_hosts(endpoint, group, host_id):
        raise HTTPException(404, "Host is outside the configured group.")
    params = {
        "hostids": [host_id],
        "output": ["itemid", "name", "key_", "units", "value_type", "lastclock", "lastvalue"],
        "filter": {"status": "0", "value_type": ["0", "3"]},
        "sortfield": "name",
        "limit": 201,
    }
    if item_id:
        params["itemids"] = [item_id]
    return records(endpoint, "item.get", params)


def serialize_item(item: dict):
    clock = str(item.get("lastclock", "0"))
    return {
        "id": str(item["itemid"]), "name": str(item["name"]), "key": str(item["key_"]),
        "units": str(item.get("units") or ""),
        "lastClock": int(clock) if clock.isdigit() else 0,
        "lastValue": str(item.get("lastvalue") or ""),
    }


def item_history(endpoint: str, group: str, host_id: str, item_id: str, hours: int):
    items = list_items(endpoint, group, host_id, item_id)
    if len(items) != 1 or str(items[0].get("itemid")) != item_id:
        raise HTTPException(404, "Metric is outside the selected host.")
    item = items[0]
    value_type = str(item.get("value_type"))
    if value_type not in ("0", "3"):
        raise HTTPException(422, "Select a numeric metric.")
    rows = records(endpoint, "history.get", {
        "history": int(value_type), "itemids": [item_id], "output": ["clock", "value"],
        "time_from": int((datetime.now(UTC) - timedelta(hours=hours)).timestamp()),
        "sortfield": "clock", "sortorder": "DESC", "limit": 500,
    })
    points = []
    for row in reversed(rows):
        try:
            clock, value = int(row["clock"]), float(row["value"])
            if 0 < clock <= 4_102_444_800 and math.isfinite(value):
                points.append({"clock": clock, "value": value})
        except (KeyError, TypeError, ValueError):
            continue
    return {"item": serialize_item(item), "points": points, "limited": len(rows) == 500}
