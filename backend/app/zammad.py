import http.client
import ipaddress
import json
import re
import socket
from urllib.parse import urlencode, urlsplit

from fastapi import HTTPException


def endpoint(value: str, allow_http: bool) -> str:
    value = value.strip().rstrip("/").removesuffix("/api/v1")
    if not re.fullmatch(r"https?://[a-zA-Z0-9.-]+(?::(?:80|443|8080|8443|3000))?", value):
        raise HTTPException(422, "Enter the Zammad server origin, e.g. https://support.example.com.")
    parts = urlsplit(value)
    if parts.scheme == "http":
        try:
            address = ipaddress.IPv4Address(parts.hostname)
        except ValueError:
            raise HTTPException(422, "HTTP requires a private IPv4 address.") from None
        if not allow_http or not any(address in ipaddress.ip_network(net) for net in (
            "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"
        )):
            raise HTTPException(422, "Use HTTPS or confirm private network HTTP.")
    return value.lower()


class Zammad:
    def __init__(self, url, token):
        self.url = url
        self.token = token

    def call(self, path, method="GET", body=None, *, binary=False, **params):
        parts = urlsplit(self.url)
        cls = http.client.HTTPSConnection if parts.scheme == "https" else http.client.HTTPConnection
        conn = cls(parts.hostname, parts.port, timeout=10)
        try:
            # Pin the validated IPv4 address while retaining the hostname for TLS.
            address = ipaddress.IPv4Address(socket.gethostbyname(parts.hostname))
            if (address.is_loopback or address.is_link_local or address.is_multicast
                    or address.is_reserved or address.is_unspecified or address.packed[0] == 0):
                raise HTTPException(403, "Zammad destination is unavailable.")
            conn._create_connection = lambda addr, timeout, source: socket.create_connection(
                (str(address), addr[1]), timeout, source
            )
            route = "/api/v1/" + path + ("?" + urlencode(params) if params else "")
            conn.request(method, route, json.dumps(body) if body is not None else None, {
                "Authorization": "Token token=" + self.token, "Content-Type": "application/json",
                "Accept": "application/json",
            })
            response = conn.getresponse()
            if response.status == 404:
                raise HTTPException(404, "Zammad record or API route not found.")
            if response.status in (401, 403):
                raise HTTPException(502, "Authentication failed." if response.status == 401 else "Permission denied. Check group access.")
            if not 200 <= response.status < 300:
                raise HTTPException(502, f"Zammad returned HTTP {response.status}. Check server settings.")
            limit = 10 * 1024 * 1024 if binary else 4_000_000
            data = response.read(limit + 1)
            if len(data) > limit:
                if binary:
                    raise HTTPException(502, "Zammad attachment exceeds the 10 MB download limit.")
                raise ValueError
            return data if binary else json.loads(data)
        except TimeoutError:
            raise HTTPException(504, "Zammad timeout. Refresh before retrying writes.") from None
        except (OSError, ValueError, http.client.HTTPException):
            message = "Check the Zammad URL, network, TLS and API response."
            if method != "GET":
                message = "Write outcome unknown. Refresh Zammad before trying again."
            raise HTTPException(502, message) from None
        finally:
            conn.close()

    def organization(self, org: int):
        return self.call(f"organizations/{org}")

    def rows(self, path, **params):
        rows = self.call(path, **params)
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise HTTPException(502, "Unexpected Zammad list response.")
        return rows

    def catalog(self, path):
        result = {}
        for page in range(1, 102):
            rows = self.rows(path, page=page, per_page=100)
            if not rows:
                return [item for item in result.values() if item is not None]
            for row in rows:
                key = row.get("id")
                if type(key) is not int or key <= 0 or key in result or not isinstance(row.get("name"), str):
                    raise HTTPException(502, "Incomplete Zammad catalog. Refresh and try again.")
                item = {"id": key, "name": row["name"]}
                if path == "organizations":
                    item.update(domain=row.get("domain") or "", active=row.get("active") is True)
                elif not row.get("active", True):
                    item = None
                result[key] = item
            if path != "organizations" and len(rows) < 100:
                return [item for item in result.values() if item is not None]
        raise HTTPException(422, "Zammad catalog exceeds the 100-page limit.")
