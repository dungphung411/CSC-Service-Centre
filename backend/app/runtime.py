import os
from typing import Literal
from urllib.parse import unquote, urlsplit


def runtime_mode() -> Literal["development", "beta"]:
    mode = os.getenv("CSC_ENV", "development")
    if mode == "development":
        return "development"
    if mode != "beta":
        raise RuntimeError("CSC workspace currently requires CSC_ENV=development or beta.")

    origin = os.getenv("CSC_APP_ORIGIN", "")
    if not origin.startswith("https://") or os.getenv("CSC_DEV_ALLOW_LAN_HTTP") == "1":
        raise RuntimeError("Beta requires an HTTPS origin and disabled development HTTP.")
    for key in ("CSC_DB_HOST", "CSC_DB_NAME", "CSC_DB_USER", "CSC_DB_PASSWORD"):
        if not os.getenv(key, "").strip():
            raise RuntimeError(f"Beta requires {key}.")
    for key in ("CSC_DB_NAME", "CSC_DB_USER"):
        if os.environ[key].lower() in {"csc", "postgres"}:
            raise RuntimeError(f"Use a dedicated beta {key}.")

    try:
        redis = urlsplit(os.getenv("CSC_REDIS_URL", ""))
        valid = (
            redis.scheme in {"redis", "rediss"}
            and redis.hostname
            and redis.port != 0
            and unquote(redis.username or "") not in {"", "default"}
            and redis.password
            and not redis.query
            and not redis.fragment
        )
    except ValueError:
        valid = False
    if not valid:
        raise RuntimeError("Beta requires a Redis URL with a named ACL user and password.")
    return "beta"
