import asyncio
import logging
import os
from contextlib import asynccontextmanager
from ipaddress import IPv4Address, IPv4Network
from typing import Literal
from urllib.parse import urlsplit

import psycopg
from fastapi import FastAPI, Response, status
from pydantic import BaseModel
from redis import Redis

from .workspace_api import app_origin, router as workspace_router
from .support import router as support_router
from . import automation
from .operations import router as operations_router
from .support_sync import router as sync_router
from .workspace_db import connect, initialize as initialize_workspace

PRIVATE_LAN_NETWORKS = tuple(
    IPv4Network(network) for network in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
)


class Health(BaseModel):
    status: Literal["ok", "ready", "unavailable"]
    checks: dict[str, bool] | None = None


class ApplicationInfo(BaseModel):
    name: str = "CSC Service Center"
    version: str = "0.1.0"
    mode: Literal["development"] = "development"


def allows_http_origin(hostname: str) -> bool:
    if hostname in {"localhost", "127.0.0.1", "::1"}:
        return True
    if os.getenv("CSC_DEV_ALLOW_LAN_HTTP") != "1":
        return False
    try:
        address = IPv4Address(hostname)
    except ValueError:
        return False
    return any(address in network for network in PRIVATE_LAN_NETWORKS)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("CSC_ENV", "development") != "development":
        raise RuntimeError("CSC workspace currently requires CSC_ENV=development.")
    origin = app_origin()
    parsed = urlsplit(origin)
    if (not parsed.hostname or origin != parsed.scheme + "://" + parsed.netloc
            or parsed.username or parsed.password
            or parsed.scheme not in {"http", "https"}
            or (parsed.scheme == "http" and not allows_http_origin(parsed.hostname))):
        raise RuntimeError(
            "Set CSC_APP_ORIGIN to an HTTPS or HTTP loopback origin. "
            "For private IPv4 HTTP in development, set CSC_DEV_ALLOW_LAN_HTTP=1."
        )
    for attempt in range(1, 5):
        try:
            initialize_workspace()
            break
        except psycopg.errors.ConnectionTimeout:
            if attempt == 4:
                raise
            logging.getLogger("uvicorn.error").warning(
                "PostgreSQL timeout at %s:%s (attempt %d/4). Retrying in 2s.",
                os.getenv("CSC_DB_HOST"), os.getenv("CSC_DB_PORT", "5432"), attempt,
            )
            await asyncio.sleep(2)
    task = asyncio.create_task(automation.worker())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(title="CSC Service Center", version="0.1.0", lifespan=lifespan)
app.include_router(workspace_router)
app.include_router(support_router)
app.include_router(sync_router)
app.include_router(operations_router)
app.include_router(automation.router)


@app.middleware("http")
async def disable_workspace_caching(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/v1/workspace/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def postgres_is_ready() -> bool:
    if not os.getenv("CSC_DB_HOST") or not os.getenv("CSC_DB_PASSWORD"):
        return False
    try:
        with connect(timeout=2) as connection:
            return connection.execute("SELECT 1 AS ready").fetchone() == {"ready": 1}
    except psycopg.Error:
        return False


def redis_is_ready() -> bool:
    from redis.exceptions import RedisError

    url = os.getenv("CSC_REDIS_URL")
    if not url:
        return False
    try:
        with Redis.from_url(url, socket_timeout=1, socket_connect_timeout=1) as client:
            return client.ping() is True
    except (RedisError, ValueError):
        return False


@app.get("/health/live", response_model_exclude_none=True)
def live() -> Health:
    return Health(status="ok")


@app.get("/health/ready", responses={503: {"model": Health}})
def ready(response: Response) -> Health:
    checks = {"postgres": postgres_is_ready(), "redis": redis_is_ready()}
    if all(checks.values()):
        return Health(status="ready", checks=checks)
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return Health(status="unavailable", checks=checks)


@app.get("/api/v1/info")
def info() -> ApplicationInfo:
    return ApplicationInfo()
