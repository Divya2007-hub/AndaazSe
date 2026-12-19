"""Same-origin SPA and API behind the trusted TLS terminator."""

import os

from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.staticfiles import StaticFiles

import re

if os.getenv("ANDAAZ_ENV") != "production" or any(
    os.getenv(k)
    for k in (
        "AWS_PROFILE",
        "AWS_DEFAULT_PROFILE",
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
        "AWS_SHARED_CREDENTIALS_FILE",
        "AWS_SESSION_TOKEN",
        "AWS_CONFIG_FILE",
    )
):
    raise RuntimeError(
        "Production requires workload credentials and ANDAAZ_ENV=production"
    )

if not re.fullmatch(
    r"arn:aws:iam::[0-9]{12}:role/(?:[^/]+/)*[\w+=,.@-]+",
    os.getenv("ANDAAZ_AWS_ROLE_ARN", ""),
):
    raise RuntimeError("Set ANDAAZ_AWS_ROLE_ARN to the attached workload role")
if not os.environ.get("ANDAAZ_DB", "").startswith("/data/"):
    raise RuntimeError("Mount persistent storage at /data and set ANDAAZ_DB")
if bool(os.getenv("GOOGLE_CLIENT_ID")) != bool(os.getenv("GOOGLE_CLIENT_SECRET")):
    raise RuntimeError("Incomplete Google OAuth credentials")

from .api.main import app as api
from pathlib import Path
import base64, hashlib

root = Path("frontend/dist")
assets = StaticFiles(directory=root)
hashes = " ".join(
    "'sha256-" + base64.b64encode(hashlib.sha256(body).digest()).decode() + "'"
    for body in re.findall(
        rb"<script[^>]*>(.*?)</script>", (root / "index.html").read_bytes(), re.S
    )
    if body
)


async def app(scope, receive, send):
    if scope["type"] == "lifespan":
        return await api(scope, receive, send)
    path = scope["path"]
    if path.startswith("/api/"):
        return await api(
            dict(scope, path=path[4:], raw_path=path[4:].encode()), receive, send
        )
    if scope["type"] == "websocket":
        return await send({"type": "websocket.close", "code": 1008})

    async def secure(message):
        if message["type"] == "http.response.start":
            MutableHeaders(scope=message).update(
                {
                    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' "
                    + os.environ["APP_ORIGIN"].replace("https://", "wss://")
                    + "; script-src 'self' "
                    + hashes
                    + "; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
                    "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
                    "Referrer-Policy": "no-referrer",
                    "X-Content-Type-Options": "nosniff",
                    "Strict-Transport-Security": "max-age=31536000",
                    "X-Frame-Options": "DENY",
                }
            )
        await send(message)

    try:
        await assets(scope, receive, secure)
    except HTTPException as exc:
        if exc.status_code == 404 and "." not in path:
            return await assets(dict(scope, path="/index.html"), receive, secure)
        return await Response(status_code=exc.status_code)(scope, receive, secure)
