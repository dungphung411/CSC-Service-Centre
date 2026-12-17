import ipaddress
import json
import math
import os
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from fastapi import HTTPException


class DisableRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def approved_endpoint(endpoint: str) -> str:
    endpoint = endpoint.strip()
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
            400, "Use an HTTPS Zabbix API URL or an explicitly approved private IPv4 HTTP connection."
        ) from error
    return endpoint


@dataclass(frozen=True)
class Target:
    endpoint: str
    group_id: str
    token: str = field(repr=False)


def ui_target(endpoint, group, token, allow_http):
    match = re.fullmatch(
        r"(https?)://([0-9.]+)(?::(80|443|8080|8443))?((?:/[\w-]+)*/api_jsonrpc\.php)",
        endpoint, re.ASCII,
    )
    if not match:
        raise HTTPException(422, "Use a private IPv4 Zabbix API URL ending in /api_jsonrpc.php.")
    scheme, host, port, path = match.groups()
    try:
        address = ipaddress.IPv4Address(host)
    except ValueError:
        raise HTTPException(422, "Invalid IPv4 address.") from None
    if not any(address in ipaddress.ip_network(net) for net in (
        "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"
    )):
        raise HTTPException(403, "Use a private network address.")
    if scheme == "http" and not allow_http:
        raise HTTPException(422, "Confirm HTTP access on a trusted private network.")
    if not re.fullmatch(r"[!-~]{1,512}", token):
        raise HTTPException(422, "Check the API token.")
    default = "443" if scheme == "https" else "80"
    suffix = f":{port}" if port and port != default else ""
    return Target(f"{scheme}://{host}{suffix}{path}", group, token)


def load_object(name: str) -> dict:
    try:
        value = json.loads(os.environ[name])
    except (KeyError, ValueError) as error:
        raise HTTPException(503, f"Configure {name} as a JSON object.") from error
    if not isinstance(value, dict):
        raise HTTPException(503, f"Configure {name} as a JSON object.")
    return value


def verify_target(tenant: str, endpoint: str, group: str) -> Target:
    if os.getenv("CSC_ZABBIX_TARGETS"):
        targets = load_object("CSC_ZABBIX_TARGETS")
        record = targets.get(tenant)
        if not isinstance(record, dict):
            raise HTTPException(403, "This customer has no approved Zabbix connection.")
        approved = record.get("url")
        group_id = record.get("group_id")
        token_key = record.get("token_key")
        if not all(isinstance(value, str) and value for value in (approved, group_id, token_key)):
            raise HTTPException(503, "Zabbix target configuration is incomplete.")
        if any(
            slug != tenant and isinstance(other, dict) and other.get("url") == approved
            and other.get("group_id") == group_id for slug, other in targets.items()
        ):
            raise HTTPException(503, "Assign each Zabbix host group to one customer.")
        token = load_object("CSC_ZABBIX_TOKENS").get(token_key)
    else:
        if tenant != os.getenv("CSC_ZABBIX_TENANT_SLUG"):
            raise HTTPException(403, "This customer has no approved Zabbix connection.")
        approved = os.getenv("CSC_ZABBIX_ALLOWED_URL", "").strip()
        group_id = os.getenv("CSC_ZABBIX_GROUP_ID")
        token = os.getenv("CSC_ZABBIX_API_TOKEN")

    if group != group_id:
        raise HTTPException(403, "Select the host group approved for this customer.")
    if not approved or endpoint.strip() != approved:
        raise HTTPException(400, "Endpoint must match the approved Zabbix API URL.")
    if not isinstance(token, str) or not token.strip():
        raise HTTPException(503, "Configure a read-only token for this customer's connection.")
    return Target(approved_endpoint(endpoint), group, token)


def rpc(target: Target, method: str, params: dict | list, *, authenticated: bool = True):
    headers = {"Content-Type": "application/json-rpc"}
    if authenticated:
        headers["Authorization"] = "Bearer " + target.token
    body = json.dumps({"jsonrpc": "2.0", "method": method, "params": params, "id": 1})
    request = Request(target.endpoint, data=body.encode(), headers=headers)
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


def records(target: Target, method: str, params: dict) -> list[dict]:
    result = rpc(target, method, params)
    if not isinstance(result, list) or not all(isinstance(item, dict) for item in result):
        raise HTTPException(502, "Unexpected Zabbix response.")
    return result


def list_hosts(target: Target, host_id: str | None = None):
    params = {
        "groupids": [target.group_id],
        "output": ["hostid", "host", "name", "status"],
        "selectInterfaces": ["type", "main", "available", "ip", "dns", "useip"],
        "limit": 101,
        "sortfield": "host",
    }
    if host_id:
        params["hostids"] = [host_id]
    hosts = records(target, "host.get", params)
    if len(hosts) > 100:
        raise HTTPException(422, "Use a host group with at most 100 visible hosts.")
    return [
        {
            "id": str(host["hostid"]),
            "name": str(host.get("name") or host["host"]),
            "hostname": str(host["host"]),
            "addresses": sorted({
                str(interface.get("ip" if str(interface.get("useip")) == "1" else "dns") or "")
                for interface in host.get("interfaces", []) if isinstance(interface, dict)
            } - {"", "0.0.0.0"}),
            "hasAgent": any(str(i.get("type")) == "1" for i in host.get("interfaces", [])
                            if isinstance(i, dict)),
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


def list_items(target: Target, host_id: str, item_id: str | None = None):
    if not list_hosts(target, host_id):
        raise HTTPException(404, "Host is outside the configured group.")
    params = {
        "hostids": [host_id],
        "output": ["itemid", "name", "key_", "units", "value_type", "lastclock", "lastvalue", "state"],
        "filter": {"status": "0", "value_type": ["0", "3"]},
        "sortfield": "name",
        "limit": 201,
    }
    if item_id:
        params["itemids"] = [item_id]
    rows = records(target, "item.get", params)
    if item_id or len(rows) <= 200:
        return rows
    # Prioritize summary items even when guest metrics fill the first page.
    params.update(searchByAny=True, startSearch=True, search={"key_": [
        "proxmox_ve.cluster.", "proxmox_ve.node.cpu", "proxmox_ve.node.mem",
        "proxmox_ve.node.max", "proxmox_ve.node.disk[", "proxmox_ve.node.uptime",
        "proxmox_ve.node.status", "system.cpu.", "vm.memory.", "vfs.fs.size[/,",
        "net.if.in[", "net.if.out[", "system.uptime",
    ]})
    priority = records(target, "item.get", params)
    return list({row["itemid"]: row for row in priority + rows}.values())


def node_addresses(target: Target, host_id: str):
    rows = records(target, "item.get", {
        "hostids": [host_id], "output": ["key_", "lastvalue", "lastclock"],
        "filter": {"status": "0", "state": "0"}, "limit": 100,
        "search": {"key_": "proxmox_ve.node.ip["}, "startSearch": True,
    })
    addresses = {}
    for row in rows:
        match = re.fullmatch(r"proxmox_ve\.node\.ip\[([^,\]]+)\]", row.get("key_", ""))
        if match and str(row.get("lastclock", "0")) != "0":
            try:
                addresses[match[1]] = str(ipaddress.ip_address(row.get("lastvalue", "")))
            except ValueError:
                continue
    return addresses


def serialize_item(item: dict):
    clock = str(item.get("lastclock", "0"))
    return {
        "id": str(item["itemid"]), "name": str(item["name"]), "key": str(item["key_"]),
        "units": str(item.get("units") or ""),
        "lastClock": int(clock) if clock.isdigit() else 0,
        "lastValue": str(item.get("lastvalue") or ""),
        "unsupported": str(item.get("state")) == "1",
    }


def item_history(target: Target, host_id: str, item_id: str, hours: int):
    items = list_items(target, host_id, item_id)
    if len(items) != 1 or str(items[0].get("itemid")) != item_id:
        raise HTTPException(404, "Metric is outside the selected host.")
    item = items[0]
    value_type = str(item.get("value_type"))
    if value_type not in ("0", "3"):
        raise HTTPException(422, "Select a numeric metric.")
    rows = records(target, "history.get", {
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
