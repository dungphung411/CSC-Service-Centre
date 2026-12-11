import os
from contextlib import asynccontextmanager
from typing import Literal
from urllib.parse import urlsplit

import psycopg
from fastapi import FastAPI, Response, status
from pydantic import BaseModel
from redis import Redis

from .pilot_api import router as pilot_router
from .pilot_db import initialize as initialize_pilot


class Health(BaseModel):
    status: Literal["ok", "ready", "unavailable"]
    checks: dict[str, bool] | None = None


class ApplicationInfo(BaseModel):
    name: str = "CSC Service Center"
    version: str = "0.1.0"
    mode: Literal["demo", "pilot"] = "demo"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    mode = os.getenv("CSC_MODE")
    if os.getenv("CSC_ENV") != "development" or mode not in {"demo", "pilot"}:
        raise RuntimeError("Beta startup requires CSC_ENV=development and CSC_MODE=demo or pilot")
    if mode == "pilot":
        origin = os.getenv("CSC_PILOT_ORIGIN", "")
        parsed = urlsplit(origin)
        if (not parsed.hostname or origin != parsed.scheme + "://" + parsed.netloc
                or parsed.username or parsed.password
                or parsed.scheme not in {"http", "https"}
                or (parsed.scheme == "http" and parsed.hostname not in {
                    "localhost", "127.0.0.1", "::1"
                })):
            raise RuntimeError("Set CSC_PILOT_ORIGIN to an HTTPS origin or an HTTP loopback origin.")
        initialize_pilot()
    yield


app = FastAPI(title="CSC Service Center", version="0.1.0", lifespan=lifespan)
app.include_router(pilot_router)


@app.middleware("http")
async def disable_pilot_caching(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/v1/pilot/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def postgres_is_ready() -> bool:
    if not os.getenv("CSC_DB_HOST") or not os.getenv("CSC_DB_PASSWORD"):
        return False
    try:
        with psycopg.connect(
            host=os.environ["CSC_DB_HOST"],
            password=os.environ["CSC_DB_PASSWORD"],
            dbname="csc",
            user="csc",
            connect_timeout=2,
        ) as connection:
            return connection.execute("SELECT 1").fetchone() == (1,)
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
    return ApplicationInfo(mode="pilot" if os.getenv("CSC_MODE") == "pilot" else "demo")
