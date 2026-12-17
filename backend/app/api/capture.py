import asyncio
import json
import sqlite3
from contextlib import contextmanager
from io import BytesIO
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from PIL import Image
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from ..integrations.cloud import reason
from ..services.memory import initialize
from .reconciliation import install, present


class Text(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=2000)


class Segment(Text):
    id: UUID
    timestamp: AwareDatetime
    source: Literal["speech", "typed"]
    recording: UUID | None = None


class Recording(BaseModel):
    consent: Literal[True]
    status: Literal["active", "paused", "finished"]


def capture(path, read, broadcast, cloud):
    router = APIRouter(prefix="/sessions/{sid}")

    @contextmanager
    def db_for(sid):
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                if (
                    sid
                    and not db.execute(
                        "SELECT 1 FROM sessions WHERE id=?", (str(sid),)
                    ).fetchone()
                ):
                    raise HTTPException(404, "Unknown session")
                yield db
        finally:
            db.close()

    with db_for(None) as db:
        initialize(db)
        db.executescript("""
        CREATE TABLE IF NOT EXISTS recordings(
          session TEXT, id TEXT PRIMARY KEY, status TEXT, started TEXT DEFAULT CURRENT_TIMESTAMP,
          updated TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS segments(
          session TEXT, id TEXT PRIMARY KEY, recording TEXT, timestamp TEXT,
          source TEXT, original TEXT, text TEXT, processed INTEGER DEFAULT 0);
        CREATE INDEX IF NOT EXISTS transcript ON segments(session);
        CREATE TABLE IF NOT EXISTS frames(
          session TEXT, id TEXT PRIMARY KEY, recording TEXT, timestamp TEXT, jpeg BLOB);
        CREATE INDEX IF NOT EXISTS evidence ON frames(session);
        """)

    def check_recording(db, sid, rid, active=False):
        row = db.execute(
            "SELECT status FROM recordings WHERE session=? AND id=?",
            (str(sid), str(rid)),
        ).fetchone()
        if not row or (active and row[0] != "active"):
            raise HTTPException(409, "Recording unavailable")

    @router.put("/recordings/{rid}")
    def recording(sid: UUID, rid: UUID, body: Recording):
        with db_for(sid) as db:
            if not db.execute(
                "UPDATE recordings SET status=?, updated=CURRENT_TIMESTAMP "
                "WHERE id=? AND session=? AND status!='finished'",
                (body.status, str(rid), str(sid)),
            ).rowcount:
                if body.status != "active":
                    raise HTTPException(409, "No open recording")
                try:
                    db.execute(
                        "INSERT INTO recordings(session,id,status) VALUES(?,?,?)",
                        (str(sid), str(rid), body.status),
                    )
                except sqlite3.IntegrityError:
                    raise HTTPException(409, "Recording closed")
        return body

    install(router, db_for, read, broadcast, check_recording, Segment, Text, cloud)

    @router.get("/capture")
    def timeline(sid: UUID):
        with db_for(sid) as db:

            def rows(sql):
                return [
                    dict(r)
                    for r in db.execute(
                        sql + " WHERE session=? ORDER BY rowid", (str(sid),)
                    )
                ]

            segments = rows("SELECT * FROM segments")
            segments = [present(db, r) for r in segments]
            return dict(
                segments=segments,
                frames=rows("SELECT id,timestamp,recording FROM frames"),
                recordings=rows("SELECT * FROM recordings"),
            )

    @router.post("/frames/{rid}")
    async def upload(sid: UUID, rid: UUID, timestamp: AwareDatetime, request: Request):
        if request.headers.get("content-type") != "image/jpeg":
            raise HTTPException(415, "JPEG required")
        buf = bytearray()
        async for chunk in request.stream():
            if len(buf) + len(chunk) > 200000:
                raise HTTPException(413, "Frame too large")
            buf.extend(chunk)
        out = BytesIO()
        try:
            with Image.open(BytesIO(buf), formats=["JPEG"]) as img:
                if max(img.size) > 800:
                    raise HTTPException(413, "Maximum dimension is 800 pixels")
                img.convert("RGB").save(out, "JPEG", quality=70)
        except (OSError, ValueError, Image.DecompressionBombError):
            raise HTTPException(415, "Invalid JPEG")
        key = str(uuid4())
        with db_for(sid) as db:
            db.execute("BEGIN IMMEDIATE")
            check_recording(db, sid, rid, True)
            count = db.execute(
                "SELECT count(*),sum(session=?) FROM frames", (str(sid),)
            ).fetchone()
            if count[0] >= 1000 or (count[1] or 0) >= 100 or out.tell() > 200000:
                raise HTTPException(413, "Frame storage limit reached")
            db.execute(
                "INSERT INTO frames VALUES(?,?,?,?,?)",
                (str(sid), key, str(rid), timestamp.isoformat(), out.getvalue()),
            )
            # Canvas encoding can finish after extraction. Attach the late evidence by capture time.
            nearby = db.execute(
                """SELECT r.id,r.data FROM reasoning r
                JOIN segments s ON s.id=r.segment WHERE r.session=?
                AND abs(julianday(s.timestamp)-julianday(?))*86400 <= 15""",
                (str(sid), timestamp.isoformat()),
            ).fetchall()
            for pid, payload in nearby:
                item = json.loads(payload)
                item["evidence"] = (item["evidence"] + [key])[-6:]
                db.execute(
                    "UPDATE reasoning SET data=? WHERE id=?", (json.dumps(item), pid)
                )
        if cloud.consent(sid).storage:
            cloud.uploading.add(key)
            try:
                await asyncio.to_thread(
                    cloud.upload, sid, key, timestamp.isoformat(), out.getvalue()
                )
            except Exception as exc:
                cloud.flag(sid, "S3", reason(exc))
            finally:
                cloud.uploading.discard(key)
        if nearby:
            await broadcast(sid, read(sid))
        return dict(id=key, timestamp=timestamp.isoformat())

    @router.get("/frames/{key}")
    def image(sid: UUID, key: UUID):
        with db_for(sid) as db:
            row = db.execute(
                "SELECT jpeg FROM frames WHERE session=? AND id=?", (str(sid), str(key))
            ).fetchone()
            if not row:
                raise HTTPException(404, "Frame missing")
            return Response(
                row[0], media_type="image/jpeg", headers={"Cache-Control": "no-store"}
            )

    @router.delete("/frames/{key}")
    async def delete(sid: UUID, key: UUID):
        if str(key) in cloud.uploading:
            raise HTTPException(409, "Upload in progress. Retry deletion shortly.")
        try:
            await asyncio.to_thread(cloud.delete, sid, key)
        except Exception as exc:
            cloud.flag(sid, "S3", reason(exc))
            raise HTTPException(
                503, "Cloud deletion failed. Local frame retained for retry."
            ) from None
        with db_for(sid) as db:
            result = {
                "deleted": db.execute(
                    "DELETE FROM frames WHERE session=? AND id=?", (str(sid), str(key))
                ).rowcount
            }
        await broadcast(sid, read(sid))
        return result

    return router
