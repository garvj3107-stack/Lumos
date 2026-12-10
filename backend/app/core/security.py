import os
import secrets
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

TOKEN = os.environ.get("LUMOS_RUN_TOKEN") or secrets.token_urlsafe(32)

class SecurityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.url.path.startswith("/api/v1/bootstrap"):
            return await call_next(request)
        if request.url.hostname not in {"127.0.0.1", "localhost", "testclient", "testserver"}:
            return JSONResponse(status_code=403, content={"code": "host_rejected", "message": "Host is not allowed"})
        host = request.headers.get("host", "")
        if host and host.split(":")[0] not in {"127.0.0.1", "localhost", "testserver"}:
            return JSONResponse(status_code=403, content={"code": "host_rejected", "message": "Host is not allowed"})
        origin = request.headers.get("origin")
        if origin:
            from urllib.parse import urlparse
            parsed = urlparse(origin)
            if parsed.hostname not in {"127.0.0.1", "localhost"}:
                return JSONResponse(status_code=403, content={"code": "origin_rejected", "message": "Origin is not allowed"})
        if request.url.path.startswith("/api/"):
            supplied = request.headers.get("x-lumos-token") or request.cookies.get("lumos_token")
            if supplied != TOKEN:
                return JSONResponse(status_code=401, content={"code": "unauthorized", "message": "Run token required"})
        return await call_next(request)
