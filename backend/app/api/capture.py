import asyncio
import json
import sqlite3
from contextlib import contextmanager
from io import BytesIO
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request, Response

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
    start_seconds:float|None=Field(None,ge=0,le=900)
    end_seconds:float|None=Field(None,ge=0,le=900)
    confidence:float|None=Field(None,ge=0,le=1)


class Recording(BaseModel):
    active_seconds:float|None=Field(None,ge=0,le=900)
    language:Literal['hi-IN','en-IN','gu-IN','multi']='hi-IN'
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
        CREATE TABLE IF NOT EXISTS segment_details(id TEXT PRIMARY KEY,language TEXT,start_seconds REAL,end_seconds REAL,confidence REAL,normalized TEXT);
        CREATE TABLE IF NOT EXISTS recording_language(recording TEXT PRIMARY KEY,language TEXT);
        CREATE TABLE IF NOT EXISTS recording_duration(recording TEXT PRIMARY KEY,active_seconds REAL);
        CREATE TABLE IF NOT EXISTS recordings(
          session TEXT, id TEXT PRIMARY KEY, status TEXT, started TEXT DEFAULT CURRENT_TIMESTAMP,
          updated TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS segments(
          session TEXT, id TEXT PRIMARY KEY, recording TEXT, timestamp TEXT,
          source TEXT, original TEXT, text TEXT, processed INTEGER DEFAULT 0);
        CREATE INDEX IF NOT EXISTS transcript ON segments(session);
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
            if body.active_seconds is not None:
                db.execute("INSERT OR REPLACE INTO recording_duration VALUES(?,?)",(str(rid),body.active_seconds))
            db.execute("INSERT OR IGNORE INTO recording_language VALUES(?,?)",(str(rid),body.language))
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
            for item in segments:
                details=db.execute("SELECT * FROM segment_details WHERE id=?",(item["id"],)).fetchone()
                if details:item.update(dict(details))
            return dict(
                segments=segments,
                recordings=rows("SELECT r.*,(SELECT active_seconds FROM recording_duration WHERE recording=r.id) AS active_seconds FROM recordings r"),
            )

    @router.post("/recordings/{rid}/audio")
    async def upload(sid:UUID,rid:UUID,request:Request):
        with db_for(sid) as db:
            check_recording(db,sid,rid)
        if not cloud.consent(sid).storage:raise HTTPException(403,"Storage consent required")
        kind=request.headers.get("content-type","").split(";")[0]
        data=await request.body()
        if not ((kind=="audio/webm" and data.startswith(bytes.fromhex("1a45dfa3"))) or (kind=="audio/ogg" and data.startswith(b"OggS")) or (kind=="audio/mp4" and data[4:8]==b"ftyp")):
            raise HTTPException(415,"Unsupported audio format")
        if str(rid) in cloud.uploading:raise HTTPException(409,"Upload already running")
        cloud.uploading.add(str(rid))
        try:
            await asyncio.to_thread(cloud.upload,sid,rid,kind,data)
        except Exception:
            raise HTTPException(503,"Private upload failed. Retry before leaving.") from None
        finally:cloud.uploading.discard(str(rid))
        return {"saved":True}

    @router.delete("/recordings/{rid}")
    async def erase(sid: UUID, rid: UUID):
        with db_for(sid) as db:
            check_recording(db, sid, rid)
            args = (str(sid), str(rid))
            db.execute(
                "UPDATE recordings SET status='finished' WHERE session=? AND id=?", args
            )
        if str(rid) in cloud.uploading:raise HTTPException(409,"Upload in progress")
        try:await asyncio.to_thread(cloud.delete,sid,rid)
        except Exception:raise HTTPException(503,"Cloud deletion failed. Retry.") from None
        with db_for(sid) as db:
            db.execute(
                "UPDATE segments SET recording=NULL WHERE session=? AND recording=?",
                args,
            )
            db.execute("DELETE FROM recording_duration WHERE recording=?",(str(rid),))
            db.execute("DELETE FROM recording_language WHERE recording=?",(str(rid),))
            db.execute("DELETE FROM recordings WHERE session=? AND id=?", args)
        await broadcast(sid,read(sid))
        return {"deleted": True}

    return router
