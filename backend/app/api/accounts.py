"""Single-process gateway. Only the authenticated account selects a database."""

import asyncio
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from collections import Counter
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.requests import HTTPConnection

TTL = 8 * 3600


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def derive(password, salt):
    return hashlib.scrypt(
        password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024**2
    )


def error(status, detail):
    return JSONResponse({"detail": detail}, status_code=status)


def gateway(path, factory):
    directory = Path(str(path) + ".accounts")
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)

    def connection():
        return closing(sqlite3.connect(directory / "accounts.sqlite"))

    with connection() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE,salt BLOB,password BLOB);
        CREATE TABLE IF NOT EXISTS custom_names(uid TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY,owner TEXT,expires INTEGER);
        """)
    production = os.getenv("ANDAAZ_ENV") == "production"
    origin = os.environ["APP_ORIGIN"] if production else "http://127.0.0.1:5173"
    if production and not re.fullmatch(
        r"https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?", origin
    ):
        raise ValueError("HTTPS APP_ORIGIN required")
    allowed = {origin} if production else {origin, "http://localhost:5173"}
    cookie = "__Host-andaaz" if production else "andaaz"
    auth = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    from .social import install

    install(auth, connection, origin, cookie, production, TTL, digest)
    workspaces = {}
    busy = Counter()
    throttle = Counter()
    gate = asyncio.Semaphore(2)

    def owner(token):
        with connection() as db:
            return db.execute(
                "SELECT id,name FROM users JOIN tokens ON owner=id WHERE hash=? AND expires>?",
                (token, time.time()),
            ).fetchone()

    def authenticate(name, password, register, old):
        with connection() as db, db:
            user = db.execute(
                "SELECT id,salt,password FROM users WHERE name=?", (name,)
            ).fetchone()
            salt = secrets.token_bytes(16) if register or not user else user[1]
            hashed = derive(password, salt)
            if register:
                uid = uuid4().hex
                try:
                    db.execute(
                        "INSERT INTO users VALUES(?,?,?,?)", (uid, name, salt, hashed)
                    )
                except sqlite3.IntegrityError:
                    return error(409, "Choose a different username")
            elif not user or not hmac.compare_digest(user[2], hashed):
                return error(401, "Invalid username or password")
            else:
                uid = user[0]
            token = secrets.token_urlsafe(32)
            db.execute(
                "DELETE FROM tokens WHERE hash=? OR expires<=?", (old, time.time())
            )
            db.execute(
                "INSERT INTO tokens VALUES(?,?,?)",
                (digest(token), uid, int(time.time()) + TTL),
            )
        response = JSONResponse({"name": name})
        response.set_cookie(
            cookie,
            token,
            max_age=TTL,
            httponly=True,
            secure=production,
            samesite="strict",
        )
        return response

    @auth.post("/auth/register")
    @auth.post("/auth/login")
    async def login(request: Request):
        try:
            body = await request.json()
            name = body["name"].strip().casefold()
            name.encode("utf8")
            password = body["password"]
            password.encode("utf8")
            if not (
                3 <= len(name) <= 48
                and isinstance(password, str)
                and 15 <= len(password) <= 256
            ):
                raise ValueError()
        except (KeyError, AttributeError, TypeError, ValueError, RecursionError):
            return error(
                422, "Use a 3–48 character username and a 15–256 character password"
            )
        async with gate:
            return await run_in_threadpool(
                authenticate,
                name,
                password,
                request.url.path.endswith("/register"),
                request.state.token,
            )

    @auth.post("/auth/logout")
    def logout(request: Request):
        with connection() as db, db:
            db.execute("DELETE FROM tokens WHERE hash=?", (request.state.token,))
        result = JSONResponse({"ok": True})
        result.delete_cookie(
            cookie, secure=production, httponly=True, samesite="strict"
        )
        return result

    @auth.get("/auth/me")
    def me(request: Request):
        user = owner(request.state.token)
        if not user:
            return {"name": None}
        # Older social sessions only have a generated internal username.
        with connection() as db:
            custom = db.execute(
                "SELECT name FROM custom_names WHERE uid=?", (user[0],)
            ).fetchone()
            if custom:
                return {"name": custom[0]}
            profile = db.execute(
                "SELECT display_name FROM identities LEFT JOIN profile_names USING(uid) "
                "WHERE uid=? LIMIT 1", (user[0],)
            ).fetchone()
        return {"name": (profile[0] or "Home cook") if profile else user[1]}

    @auth.patch("/auth/me")
    def edit_name(request: Request, body: dict):
        user = owner(request.state.token)
        if not user:
            return error(401, "Sign in to change your name")
        raw = body.get("name")
        name = " ".join(raw.split()) if isinstance(raw, str) else ""
        if not 1 <= len(name) <= 80 or not name.isprintable():
            return error(422, "Enter a display name of 1 to 80 characters")
        with connection() as db, db:
            db.execute(
                "INSERT INTO custom_names VALUES(?,?) ON CONFLICT(uid) "
                "DO UPDATE SET name=excluded.name",
                (user[0], name),
            )
        return {"name": name}

    @auth.get("/health")
    def health():
        return {"status": "ok"}

    from . import library, circles
    circles.install(auth, connection, directory, owner)

    library.install(auth, connection, directory, owner)
    minute = 0

    async def dispatch(scope, receive, send):
        nonlocal minute
        if scope["type"] == "lifespan":
            return await auth(scope, receive, send)
        socket = scope["type"] == "websocket"
        conn = HTTPConnection(scope)
        path = scope["path"]

        async def output(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.update(
                    {
                        "Cache-Control": "private, no-store",
                        "X-Content-Type-Options": "nosniff",
                        "Referrer-Policy": "no-referrer",
                        "X-Frame-Options": "DENY",
                        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
                    }
                )
                if production:
                    headers["Strict-Transport-Security"] = "max-age=31536000"
            await send(message)

        async def deny(code):
            if socket:
                return await send({"type": "websocket.close", "code": 1008})
            await error(code, "Request denied")(scope, receive, output)

        incoming = conn.headers.get("origin")
        if (
            incoming
            or socket
            or production
            and scope.get("method") not in ("GET", "HEAD")
        ) and incoming not in allowed:
            return await deny(403)
        now = int(time.monotonic() / 60)
        if minute != now:
            throttle.clear()
            minute = now
        ip = conn.client.host if conn.client else "-"

        def exceeded(key, limit):
            throttle[key] += 1
            return throttle[key] > limit

        if exceeded(ip, 360) or (
            (
                path in ("/auth/register", "/auth/login")
                or path.startswith("/auth/social/")
            )
            and exceeded((ip, "auth"), 20 if path.startswith("/auth/social/") else 10)
        ):
            return await deny(429)
        token = digest(conn.cookies.get(cookie, ""))
        scope.setdefault("state", {})["token"] = token
        public = (
            path.startswith("/auth/social/")
            or path == "/library" or path.startswith("/library/")
            or path
            in (
                "/auth/providers",
                "/auth/me",
                "/auth/login",
                "/auth/logout",
                "/auth/register",
                "/health",
            )
        ) and not socket
        target = auth
        if not public:
            user = owner(token)
            if not user:
                return await deny(401)
            uid = user[0]
            if (path == "/recipes/translate" or (scope.get("method") == "PUT" and "/photos/" in path)) and exceeded(("media", uid), 20):
                return await deny(429)
            if exceeded(("account", uid), 300):
                return await deny(429)
            if uid not in workspaces:
                if len(workspaces) >= 64:
                    victim = next((key for key in workspaces if not busy[key]), None)
                    if not victim:
                        return await deny(503)
                    del workspaces[victim]
                    busy.pop(victim, None)
                workspaces[uid] = factory(
                    directory / (uid + ".sqlite"),
                    published=lambda titles: library.measures(connection, titles),
                )
            workspace = workspaces.pop(uid)
            workspaces[uid] = workspace

            async def target(scope, receive, output):
                busy[uid] += 1
                try:
                    await workspace(scope, receive, output)
                finally:
                    busy[uid] -= 1

        if not socket:
            body = bytearray()
            while True:
                msg = await receive()
                if msg["type"] == "http.disconnect":
                    return
                body.extend(msg["body"])
                if len(body) > (
                    8192
                    if public
                    else 64 * 1024 * 1024
                    if path.endswith("/audio") and "/recordings/" in path
                    else 12000000
                    if path.endswith("/documents") or "/photos/" in path
                    else 512000
                ):
                    return await deny(413)
                if not msg.get("more_body"):
                    break
            sent = False

            async def replay():
                nonlocal sent
                if sent:
                    return await receive()
                sent = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}

            if not public and not owner(token):
                return await deny(401)
            if not public and scope["method"] == "DELETE" and re.fullmatch(r"/recipes/[a-fA-F0-9-]{36}", path):
                # Withdraw the public copy before deleting the private original.
                with connection() as db, db:
                    db.execute("DELETE FROM circle_shares WHERE uid=? AND source=?", (uid, path.split("/")[-1].lower()))
                    db.execute("""DELETE FROM recipe_hearts WHERE recipe IN
                        (SELECT id FROM publications JOIN books USING(slug)
                         WHERE owner=? AND source=?)""", (uid, path.split("/")[-1].lower()))
                    db.execute("""DELETE FROM readership WHERE id IN
                        (SELECT id FROM publications JOIN books USING(slug)
                         WHERE owner=? AND source=?)""", (uid, path.split("/")[-1].lower()))
                    db.execute("""DELETE FROM publications WHERE slug IN
                        (SELECT slug FROM books WHERE owner=?) AND source=?""",
                        (uid, path.split("/")[-1].lower()))
            return await target(scope, replay, output)
        task = asyncio.create_task(target(scope, receive, output))
        try:
            while True:
                if (await asyncio.wait({task}, timeout=1))[0]:
                    return await task
                if not owner(token):
                    await deny(401)
                    return
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    return dispatch
