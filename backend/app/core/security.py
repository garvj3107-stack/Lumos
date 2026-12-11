import fnmatch
import os
import secrets
from urllib.parse import urlparse
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

TOKEN = os.environ.get("LUMOS_RUN_TOKEN") or secrets.token_urlsafe(32)
LOCAL_HOSTS = {"127.0.0.1", "localhost", "testclient", "testserver"}
LOCAL_ORIGIN_HOSTS = {"127.0.0.1", "localhost"}


def _split_csv(value: str | None) -> list[str]:
    if not value:
        return []
    return [item.strip() for item in value.split(",") if item.strip()]


def allowed_hosts() -> set[str]:
    hosts = set(LOCAL_HOSTS)
    for item in _split_csv(os.environ.get("LUMOS_ALLOWED_HOSTS")):
        hosts.add(item.split(":")[0].lower())
    render_host = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "").strip().lower()
    if render_host:
        hosts.add(render_host)
    return hosts


def allowed_origins() -> list[str]:
    return _split_csv(os.environ.get("LUMOS_ALLOWED_ORIGINS"))


def is_allowed_host(hostname: str | None) -> bool:
    if not hostname:
        return False
    clean = hostname.split(":")[0].lower()
    return any(fnmatch.fnmatch(clean, pattern) for pattern in allowed_hosts())


def is_allowed_origin(origin: str) -> bool:
    parsed = urlparse(origin)
    if parsed.hostname and parsed.hostname.lower() in LOCAL_ORIGIN_HOSTS:
        return True
    origin_normalized = f"{parsed.scheme}://{parsed.netloc}".lower() if parsed.scheme and parsed.netloc else origin.lower()
    for pattern in allowed_origins():
        pat = pattern.rstrip("/").lower()
        if "://" in pat:
            if fnmatch.fnmatch(origin_normalized, pat):
                return True
        elif parsed.hostname and fnmatch.fnmatch(parsed.hostname.lower(), pat):
            return True
    return False


class SecurityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.url.path == "/health":
            return await call_next(request)
        if not is_allowed_host(request.url.hostname):
            return JSONResponse(status_code=403, content={"code": "host_rejected", "message": "Host is not allowed"})
        host = request.headers.get("host", "")
        if host and not is_allowed_host(host):
            return JSONResponse(status_code=403, content={"code": "host_rejected", "message": "Host is not allowed"})
        origin = request.headers.get("origin")
        if origin and not is_allowed_origin(origin):
            return JSONResponse(status_code=403, content={"code": "origin_rejected", "message": "Origin is not allowed"})
        if request.url.path.startswith("/api/v1/bootstrap"):
            return await call_next(request)
        if request.method != "OPTIONS" and request.url.path.startswith("/api/"):
            supplied = request.headers.get("x-lumos-token") or request.cookies.get("lumos_token")
            if supplied != TOKEN:
                return JSONResponse(status_code=401, content={"code": "unauthorized", "message": "Run token required"})
        return await call_next(request)
