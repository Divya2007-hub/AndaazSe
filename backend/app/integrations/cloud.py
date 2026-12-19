"""Local opt-in AWS boundary. No client or network request on startup."""

import os
import re
import sqlite3
import time
from contextlib import contextmanager
from threading import Lock

import boto3
from botocore.config import Config
from botocore.exceptions import (
    ClientError,
)
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict

load_dotenv()
BUCKET = "andaazse-media-236779050703-us-east-1-an"
IDENTITY = "arn:aws:iam::236779050703:user/andaazse-developer"


class OptIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    text: bool = False

    storage: bool = False
    audio: bool = False


def limit(name, default):
    return max(0, min(default, int(os.getenv(name, str(default)))))


def allowed_identity(arn):
    if os.getenv("ANDAAZ_ENV") != "production":
        return arn == IDENTITY or (
            not os.getenv("AWS_PROFILE") and ":assumed-role/" in arn
        )
    role = os.environ.get("ANDAAZ_AWS_ROLE_ARN", "")
    match = re.fullmatch(r"arn:aws:iam::(\d{12}):role/(?:[^/]+/)*([\w+=,.@-]+)", role)
    return bool(
        match and arn.startswith(f"arn:aws:sts::{match[1]}:assumed-role/{match[2]}/")
    )


def aws_session():
    session = boto3.Session(region_name=os.getenv("AWS_REGION", "us-east-1"))
    sts = session.client("sts", config=config())
    arn = sts.get_caller_identity()["Arn"]
    if not allowed_identity(arn):
        raise PermissionError("Unexpected AWS identity")
    return session


def config():
    return Config(connect_timeout=4, read_timeout=24, retries={"total_max_attempts": 1})


def reason(exc):
    if isinstance(exc, RuntimeError) and str(exc) in ("Session limit reached",):
        return "Unavailable · " + str(exc)
    if isinstance(exc, ClientError):
        error = exc.response["Error"]
        if error["Code"] in ("AccessDenied", "AccessDeniedException"):
            if any(
                x in error["Message"].lower()
                for x in ("verif", "processing your", "activation")
            ):
                return "Verification pending"
            return "Unavailable · access denied"
        return "Unavailable · " + error["Code"][:55]
    return "Unavailable · " + type(exc).__name__


class Cloud:
    def __init__(self, path):
        self.path = path
        self.options = {}
        self.status = {}
        self.lock = Lock()
        self.session = None
        self.active = set()
        self.uploading = set()
        self.limits = dict(
            seconds=limit("CLOUD_SECONDS", 900),
            calls=30,
        )
        with self.db() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS usage_log(session TEXT PRIMARY KEY,started REAL,calls INTEGER DEFAULT 0,
              input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0, audio_bytes INTEGER DEFAULT 0,
              streams INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS audio_objects(session TEXT,recording TEXT PRIMARY KEY,object_key TEXT,mime TEXT);
            """)

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def client(self, name):
        with self.lock:
            if not self.session:
                self.session = aws_session()
            return self.session.client(name, config=config())

    def flag(self, sid, service, status):
        self.status.setdefault(str(sid), {})[service] = status

    def consent(self, sid):
        return self.options.get(str(sid), OptIn())

    def info(self, sid):
        key = str(sid)
        with self.db() as db:
            row = db.execute(
                "SELECT session,started,calls,input_tokens,output_tokens,audio_bytes,streams FROM usage_log WHERE session=?",
                (key,),
            ).fetchone()
            recordings = [
                r[0]
                for r in db.execute(
                    "SELECT recording FROM audio_objects WHERE session=?", (key,)
                )
            ]
        states = dict(self.status.get(key, {}))
        return dict(
            consent=self.consent(sid),
            services=states,
            usage=dict(row) if row else {},
            limits=self.limits,
            recordings=recordings,
        )

    def reserve(self, sid, kind):
        if kind not in ("calls", "streams"):
            raise ValueError("Unknown resource")
        key = str(sid)
        now = time.time()
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute(
                "INSERT OR IGNORE INTO usage_log(session,started) VALUES(?,?)",
                (key, now),
            )
            row = db.execute(
                "SELECT session,started,calls,input_tokens,output_tokens,audio_bytes,streams FROM usage_log WHERE session=?",
                (key,),
            ).fetchone()
            remaining = (
                self.limits["seconds"] - row["audio_bytes"] / 32000
                if kind == "streams"
                else self.limits["seconds"]
            )
            maximum = 90 if kind == "streams" else self.limits[kind]
            if remaining <= 0 or row[kind] >= maximum:
                raise RuntimeError("Session limit reached")
            db.execute(f"UPDATE usage_log SET {kind}={kind}+1 WHERE session=?", (key,))
            return remaining

    def s3(self):
        if os.environ.get("S3_BUCKET_NAME", BUCKET) != BUCKET:
            raise PermissionError("Unexpected bucket")
        return self.client("s3")

    def put_private(self, key, mime, data):
        from urllib.parse import urlsplit

        import httpx

        params = {
            "Bucket": BUCKET,
            "Key": key,
            "ContentType": mime,
            "ServerSideEncryption": "AES256",
            "CacheControl": "private, no-store",
            "ContentLength": len(data),
        }
        # Keep the temporary signed URL off the browser and out of access logs.
        url = self.s3().generate_presigned_url(
            "put_object", Params=params, ExpiresIn=120
        )
        parsed = urlsplit(url)
        if parsed.scheme != "https" or parsed.hostname not in {
            f"{BUCKET}.s3.amazonaws.com",
            f"{BUCKET}.s3.us-east-1.amazonaws.com",
            "s3.us-east-1.amazonaws.com",
        }:
            raise PermissionError("Unexpected storage endpoint")
        with httpx.Client(
            timeout=60, trust_env=False, follow_redirects=False
        ) as client:
            response = client.put(
                url,
                content=data,
                headers={
                    "Content-Type": mime,
                    "x-amz-server-side-encryption": "AES256",
                    "Cache-Control": "private, no-store",
                },
            )
            if response.status_code != 200:
                raise RuntimeError("Private upload failed")

    def upload(self, sid, rid, mime, data):
        if not self.consent(sid).storage or len(data) > 64 * 1024 * 1024:
            raise PermissionError()
        key = f"andaaz/{sid}/audio/{rid}"
        self.put_private(key, mime, data)
        with self.db() as db:
            db.execute(
                "INSERT OR REPLACE INTO audio_objects VALUES(?,?,?,?)",
                (str(sid), str(rid), key, mime),
            )

    def object_key(self, sid, rid):
        with self.db() as db:
            item = db.execute(
                "SELECT object_key FROM audio_objects WHERE session=? AND recording=?",
                (str(sid), str(rid)),
            ).fetchone()
            return item[0] if item else None

    def delete(self, sid, rid):
        key = self.object_key(sid, rid)
        if not key:
            return
        self.s3().delete_object(Bucket=BUCKET, Key=key)
        with self.db() as db:
            db.execute(
                "DELETE FROM audio_objects WHERE session=? AND recording=?",
                (str(sid), str(rid)),
            )
