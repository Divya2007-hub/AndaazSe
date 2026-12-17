"""Local opt-in AWS boundary. No client or network request on startup."""

import json
import os
import sqlite3
import time
from contextlib import contextmanager
from threading import Lock

import boto3
from botocore.config import Config
from botocore.exceptions import (
    ClientError,
    ConnectionClosedError,
    ConnectTimeoutError,
    ReadTimeoutError,
)
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, Field

load_dotenv()
BUCKET = "andaazse-media-236779050703-us-east-1-an"
IDENTITY = "arn:aws:iam::236779050703:user/andaazse-developer"


class OptIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    text: bool = False
    vision: bool = False
    storage: bool = False
    audio: bool = False


def limit(name, default):
    return max(0, min(default, int(os.getenv(name, str(default)))))


def aws_session():
    session = boto3.Session(region_name=os.getenv("AWS_REGION", "us-east-1"))
    sts = session.client("sts", config=config())
    arn = sts.get_caller_identity()["Arn"]
    if arn != IDENTITY and not (
        not os.getenv("AWS_PROFILE") and ":assumed-role/" in arn
    ):
        raise PermissionError("Unexpected AWS identity")
    return session


def config():
    return Config(connect_timeout=4, read_timeout=24, retries={"total_max_attempts": 1})


def reason(exc):
    if isinstance(exc, RuntimeError) and str(exc) in (
        "Session limit reached",
        "Visual limit reached",
    ):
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


class Observation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    description: str = Field(min_length=1, max_length=400)
    ingredient: str | None = None
    count: int | None = Field(None, ge=1, le=100)
    uncertain: bool = True


class Cloud:
    def __init__(self, path):
        self.path = path
        self.options = {}
        self.status = {}
        self.blocked = (
            "Unavailable · last test: operation not allowed"
            if os.getenv("BEDROCK_PAUSED") == "1"
            else None
        )
        self.lock = Lock()
        self.session = None
        self.active = set()
        self.uploading = set()
        self.limits = dict(
            seconds=limit("CLOUD_SECONDS", 600),
            calls=limit("BEDROCK_CALLS", 30),
            visual=limit("VISION_CALLS", 15),
            tokens=limit("BEDROCK_OUTPUT", 1200),
            images=limit("CLOUD_IMAGES", 30),
            bytes=limit("IMAGE_BYTES", 200000),
        )
        with self.db() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS usage_log(session TEXT PRIMARY KEY,started REAL,calls INTEGER DEFAULT 0,
              visual INTEGER DEFAULT 0, last_visual REAL DEFAULT 0, images INTEGER DEFAULT 0,
              input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0, audio_bytes INTEGER DEFAULT 0,
              streams INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS cloud_images(session TEXT,frame TEXT PRIMARY KEY,object_key TEXT,stamp TEXT);
            CREATE TABLE IF NOT EXISTS observations(session TEXT,data TEXT);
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
                "SELECT * FROM usage_log WHERE session=?", (key,)
            ).fetchone()
            obs = [
                json.loads(x[0])
                for x in db.execute(
                    "SELECT data FROM observations WHERE session=? ORDER BY rowid DESC LIMIT 15",
                    (key,),
                )
            ]
            frames = [
                r[0]
                for r in db.execute(
                    "SELECT frame FROM cloud_images WHERE session=?", (key,)
                )
            ]
        states = dict(self.status.get(key, {}))
        if self.blocked:
            states["Bedrock"] = self.blocked
        return dict(
            consent=self.consent(sid),
            services=states,
            usage=dict(row) if row else {},
            limits=self.limits,
            observations=obs,
            frames=frames,
        )

    def reserve(self, sid, kind, visual=False):
        if kind not in ("calls", "images", "streams"):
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
                "SELECT * FROM usage_log WHERE session=?", (key,)
            ).fetchone()
            remaining = self.limits["seconds"] - (now - row["started"])
            maximum = 8 if kind == "streams" else self.limits[kind]
            if remaining <= 0 or row[kind] >= maximum:
                raise RuntimeError("Session limit reached")
            if visual:
                if row["visual"] >= self.limits["visual"] or now - row[
                    "last_visual"
                ] < max(10, int(os.getenv("VISION_INTERVAL", "30"))):
                    raise RuntimeError("Visual limit reached")
                db.execute(
                    "UPDATE usage_log SET visual=visual+1,last_visual=? WHERE session=?",
                    (now, key),
                )
            db.execute(f"UPDATE usage_log SET {kind}={kind}+1 WHERE session=?", (key,))
            return remaining

    def converse(self, sid, prompt, content, visual=False):
        permission = "vision" if visual else "text"
        name = "Vision" if visual else "Bedrock"
        if self.blocked:
            raise PermissionError("Bedrock unavailable")
        for attempt in range(2):
            if not getattr(self.consent(sid), permission):
                raise PermissionError("Consent required")
            try:
                self.reserve(sid, "calls", visual)
                self.flag(sid, name, "Processing")
                response = self.client("bedrock-runtime").converse(
                    modelId=os.getenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0"),
                    system=[{"text": prompt}],
                    messages=[{"role": "user", "content": content}],
                    inferenceConfig={
                        "maxTokens": self.limits["tokens"],
                        "temperature": 0,
                    },
                )
                usage = response.get("usage", {})
                with self.db() as db:
                    db.execute(
                        "UPDATE usage_log SET input_tokens=input_tokens+?, output_tokens=output_tokens+? WHERE session=?",
                        (
                            usage.get("inputTokens", 0),
                            usage.get("outputTokens", 0),
                            str(sid),
                        ),
                    )
                self.flag(sid, name, "Successfully tested")
                return response["output"]["message"]["content"][0]["text"]
            except Exception as exc:
                self.flag(sid, name, reason(exc))
                code = (
                    exc.response["Error"]["Code"]
                    if isinstance(exc, ClientError)
                    else ""
                )
                if code in (
                    "AccessDenied",
                    "AccessDeniedException",
                    "ValidationException",
                ):
                    self.blocked = reason(exc)
                transient = isinstance(
                    exc, (ConnectTimeoutError, ConnectionClosedError, ReadTimeoutError)
                ) or code in (
                    "ThrottlingException",
                    "ServiceUnavailableException",
                    "InternalServerException",
                )
                if not transient or attempt or visual:
                    raise
                time.sleep(0.5 * 2**attempt)

    def s3(self):
        if os.environ.get("S3_BUCKET_NAME", BUCKET) != BUCKET:
            raise PermissionError("Unexpected bucket")
        return self.client("s3")

    def upload(self, sid, frame, stamp, jpeg):
        if not self.consent(sid).storage or len(jpeg) > self.limits["bytes"]:
            raise PermissionError()
        self.reserve(sid, "images")
        key = f"andaaz/{sid}/{frame}.jpg"
        self.flag(sid, "S3", "Processing")
        try:
            client = self.s3()
            with self.db() as db:
                db.execute(
                    "INSERT INTO cloud_images VALUES(?,?,?,?)",
                    (str(sid), str(frame), key, stamp),
                )
            client.put_object(
                Bucket=BUCKET,
                Key=key,
                Body=jpeg,
                ContentType="image/jpeg",
                Metadata={"captured": stamp},
            )
            self.flag(sid, "S3", "Successfully tested")
        except Exception as exc:
            self.flag(sid, "S3", reason(exc))
            raise

    def object_key(self, sid, frame):
        with self.db() as db:
            row = db.execute(
                "SELECT object_key FROM cloud_images WHERE session=? AND frame=?",
                (str(sid), str(frame)),
            ).fetchone()
            return row[0] if row else None

    def retrieve(self, sid, frame):
        key = self.object_key(sid, frame)
        if not key:
            raise LookupError()
        response = self.s3().get_object(Bucket=BUCKET, Key=key)
        with response["Body"] as body:
            data = body.read(200001)
        if len(data) > 200000 or response["ContentType"] != "image/jpeg":
            raise ValueError()
        return data

    def delete(self, sid, frame):
        key = self.object_key(sid, frame)
        if not key:
            return
        self.s3().delete_object(Bucket=BUCKET, Key=key)
        with self.db() as db:
            db.execute(
                "DELETE FROM cloud_images WHERE session=? AND frame=?",
                (str(sid), str(frame)),
            )
