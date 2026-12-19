"""Authorization code flow. Provider subjects never link accounts by email."""

import base64
import hashlib
import os
import secrets
import time
from uuid import uuid4
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import HTTPException, Request
from fastapi.responses import RedirectResponse

MS = "https://login.microsoftonline.com/common/oauth2/v2.0/"
PROVIDERS = {
    "google": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
        "openid profile",
        "sub",
    ),
    "github": (
        "https://github.com/login/oauth/authorize",
        "https://github.com/login/oauth/access_token",
        "https://api.github.com/user",
        "read:user",
        "id",
    ),
    "microsoft": (
        MS + "authorize",
        MS + "token",
        "https://graph.microsoft.com/oidc/userinfo",
        "openid profile",
        "sub",
    ),
}


GOOGLE_KEYS = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=8)


def google_profile(token, client_id, nonce):
    key = GOOGLE_KEYS.get_signing_key_from_jwt(token)
    claims = jwt.decode(
        token,
        key.key,
        algorithms=["RS256"],
        audience=client_id,
        issuer=["https://accounts.google.com", "accounts.google.com"],
        options={"require": ["iss", "aud", "sub", "iat", "exp", "nonce"]},
    )
    if (
        claims.get("azp", client_id) != client_id
        or not isinstance(claims["nonce"], str)
        or not secrets.compare_digest(claims["nonce"].encode(), nonce.encode())
    ):
        raise ValueError("Invalid Google identity")
    return claims


def credentials(provider):
    return tuple(
        os.getenv(provider.upper() + suffix, "").strip()
        for suffix in ("_CLIENT_ID", "_CLIENT_SECRET")
    )


def install(auth, connection, origin, cookie, secure, ttl, digest):
    with connection() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS oauth_requests(state TEXT PRIMARY KEY, provider TEXT, verifier TEXT, expires INTEGER, destination TEXT);
        CREATE TABLE IF NOT EXISTS profile_names(uid TEXT PRIMARY KEY, display_name TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS identities(provider TEXT, subject TEXT, uid TEXT, PRIMARY KEY(provider,subject));
        CREATE INDEX IF NOT EXISTS identities_uid ON identities(uid);
        """)

    @auth.get("/auth/providers")
    def providers():
        return [key for key in PROVIDERS if all(credentials(key))]

    def site(state):
        # The random state is stored hashed and binds both legs to one allowlisted origin.
        return (
            "http://localhost:5173"
            if not secure and state.startswith("localhost.")
            else origin
        )

    def callback(key, state):
        return site(state) + "/api/auth/social/" + key + "/callback"

    @auth.get("/auth/social/{provider}")
    def begin(provider: str, destination: str = "/studio", local: bool = False):
        if provider not in providers():
            raise HTTPException(404, "Sign-in unavailable")
        state = ("localhost." if local and not secure else "") + secrets.token_urlsafe(
            32
        )
        verifier = secrets.token_urlsafe(48)
        challenge = (
            base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .decode()
            .rstrip("=")
        )
        with connection() as db, db:
            db.execute("DELETE FROM oauth_requests WHERE expires<?", (time.time(),))
            db.execute(
                "INSERT INTO oauth_requests VALUES(?,?,?,?,?)",
                (
                    digest(state),
                    provider,
                    verifier,
                    time.time() + 600,
                    destination if destination in {"/discover", "/cookbook", "/circles", "/cook", "/profile"} else "/studio",
                ),
            )
        url, _, _, scope, _ = PROVIDERS[provider]
        response = RedirectResponse(
            url
            + "?"
            + urlencode(
                dict(
                    client_id=credentials(provider)[0],
                    scope=scope,
                    response_type="code",
                    redirect_uri=callback(provider, state),
                    state=state,
                    **(
                        {"nonce": digest("nonce:" + verifier)}
                        if provider == "google"
                        else {}
                    ),
                    code_challenge=challenge,
                    code_challenge_method="S256",
                )
            ),
            303,
        )
        response.set_cookie(
            cookie + "-oauth",
            state,
            max_age=600,
            httponly=True,
            secure=secure,
            samesite="lax",
        )
        return response

    @auth.get("/auth/social/{provider}/callback")
    def complete(request: Request, provider: str, state: str = "", code: str = ""):
        failure = RedirectResponse(site(state) + "/studio?signin=failed", 303)
        if (
            provider not in providers()
            or not state
            or not secrets.compare_digest(
                state.encode(), request.cookies.get(cookie + "-oauth", "").encode()
            )
        ):
            return failure
        with connection() as db, db:
            row = db.execute(
                "DELETE FROM oauth_requests WHERE state=? AND provider=? AND expires>? RETURNING verifier,destination",
                (digest(state), provider, time.time()),
            ).fetchone()
        if not row or not code:
            return failure
        _, token_url, profile, _, field = PROVIDERS[provider]
        client_id, secret = credentials(provider)
        try:
            with httpx.Client(timeout=12) as client:
                tokens = (
                    client.post(
                        token_url,
                        data=dict(
                            grant_type="authorization_code",
                            code=code,
                            client_id=client_id,
                            client_secret=secret,
                            redirect_uri=callback(provider, state),
                            code_verifier=row[0],
                        ),
                        headers={"Accept": "application/json"},
                    )
                    .raise_for_status()
                    .json()
                )
                if provider == "google":
                    info = google_profile(
                        tokens["id_token"], client_id, digest("nonce:" + row[0])
                    )
                else:
                    info = client.get(
                        profile,
                        headers={"Authorization": "Bearer " + tokens["access_token"]},
                    ).raise_for_status().json()
                subject = info[field]
                display = info.get("name") or info.get("given_name")
                if not isinstance(subject, (str, int)) or not subject:
                    return failure
        except (
            httpx.HTTPError,
            KeyError,
            ValueError,
            TypeError,
            jwt.PyJWTError,
            OSError,
        ):
            return failure
        session = secrets.token_urlsafe(32)
        with connection() as db, db:
            db.execute("BEGIN IMMEDIATE")
            found = db.execute(
                "SELECT uid FROM identities WHERE provider=? AND subject=?",
                (provider, str(subject)),
            ).fetchone()
            uid = found[0] if found else uuid4().hex
            if not found:
                db.execute(
                    "INSERT INTO users VALUES(?,?,?,?)",
                    (
                        uid,
                        provider + "-" + uid,
                        secrets.token_bytes(16),
                        secrets.token_bytes(64),
                    ),
                )
                db.execute(
                    "INSERT INTO identities VALUES(?,?,?)",
                    (provider, str(subject), uid),
                )
            if isinstance(display, str) and display.strip():
                db.execute(
                    "INSERT INTO profile_names VALUES(?,?) ON CONFLICT(uid) "
                    "DO UPDATE SET display_name=excluded.display_name",
                    (uid, " ".join(display.split())[:80]),
                )
            db.execute(
                "DELETE FROM tokens WHERE expires<=? OR hash=?",
                (time.time(), request.state.token),
            )
            db.execute(
                "INSERT INTO tokens VALUES(?,?,?)",
                (digest(session), uid, int(time.time()) + ttl),
            )
        response = RedirectResponse(site(state) + row[1] + "?signin=ok", 303)
        response.delete_cookie(cookie + "-oauth", secure=secure)
        response.set_cookie(
            cookie, session, max_age=ttl, httponly=True, secure=secure, samesite="lax"
        )
        return response
