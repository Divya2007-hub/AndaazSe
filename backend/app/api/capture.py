import sqlite3
from contextlib import contextmanager
from io import BytesIO
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from PIL import Image
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from ..services.parser import parse
from ..models.events import Event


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


def capture(path, read, append):
    router = APIRouter(prefix="/sessions/{sid}")

    @contextmanager
    def db_for(sid):
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                if sid and not db.execute("SELECT 1 FROM sessions WHERE id=?", (str(sid),)).fetchone():
                    raise HTTPException(404, "Unknown session")
                yield db
        finally:
            db.close()

    with db_for(None) as db:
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
        row = db.execute("SELECT status FROM recordings WHERE session=? AND id=?",
                         (str(sid), str(rid))).fetchone()
        if not row or (active and row[0] != "active"):
            raise HTTPException(409, "Recording unavailable")

    @router.put("/recordings/{rid}")
    def recording(sid: UUID, rid: UUID, body: Recording):
        with db_for(sid) as db:
            if not db.execute("UPDATE recordings SET status=?, updated=CURRENT_TIMESTAMP "
                              "WHERE id=? AND session=? AND status!='finished'",
                              (body.status, str(rid), str(sid))).rowcount:
                if body.status != "active":
                    raise HTTPException(409, "No open recording")
                try:
                    db.execute("INSERT INTO recordings(session,id,status) VALUES(?,?,?)",
                               (str(sid), str(rid), body.status))
                except sqlite3.IntegrityError:
                    raise HTTPException(409, "Recording closed")
        return body

    def segment(db, sid, key):
        row = db.execute("SELECT * FROM segments WHERE session=? AND id=?", (str(sid), str(key))).fetchone()
        if not row:
            raise HTTPException(404, "Segment not found")
        return dict(row, proposal=parse(row["text"]))

    @router.get("/capture")
    def timeline(sid: UUID):
        with db_for(sid) as db:
            def rows(sql):
                return [dict(r) for r in db.execute(sql+" WHERE session=? ORDER BY rowid", (str(sid),))]
            segments = rows("SELECT * FROM segments")
            for row in segments:
                row["proposal"] = parse(row["text"])
            return dict(segments=segments, frames=rows("SELECT id,timestamp,recording FROM frames"),
                        recordings=rows("SELECT * FROM recordings"))

    async def apply(sid, row, confirm=False):
        p = row["proposal"].copy()
        kind = p.pop("kind")
        if row["processed"] or (kind not in ("add", "plan") and not confirm):
            return row
        if kind not in ("add", "plan", "proposal", "observation"):
            raise HTTPException(422, "Use manual entry to resolve this segment")
        action = {"proposal": "add", "observation": "cue"}.get(kind, kind)
        event = Event(id=row["id"], action=action, transcript=row["text"],
                      source="speech" if row["source"] == "speech" else "manual", **p)
        try:
            await append(sid, event)
        except HTTPException as exc:
            if exc.status_code == 422:
                return row
            if exc.status_code != 409 or not any(e["id"] == row["id"] for e in read(sid)["history"]):
                raise
        with db_for(sid) as db:
            db.execute("UPDATE segments SET processed=1 WHERE session=? AND id=?", (str(sid), row["id"]))
        return dict(row, processed=1)

    @router.post("/segments")
    async def save(sid: UUID, body: Segment):
        with db_for(sid) as db:
            if body.recording:
                check_recording(db, sid, body.recording)
            db.execute("INSERT OR IGNORE INTO segments(session,id,recording,timestamp,source,original,text)"
                       " VALUES(?,?,?,?,?,?,?)", (str(sid), str(body.id),
                       str(body.recording) if body.recording else None, body.timestamp.isoformat(),
                       body.source, body.text, body.text))
            row = segment(db, sid, body.id)
        return await apply(sid, row)

    @router.patch("/segments/{key}")
    def correct(sid: UUID, key: UUID, body: Text):
        with db_for(sid) as db:
            db.execute("UPDATE segments SET text=? WHERE session=? AND id=?",
                       (body.text, str(sid), str(key)))
            return segment(db, sid, key)

    @router.post("/segments/{key}/confirm")
    async def confirm(sid: UUID, key: UUID):
        with db_for(sid) as db:
            row = segment(db, sid, key)
        return await apply(sid, row, True)

    @router.post("/frames/{rid}")
    async def upload(sid: UUID, rid: UUID, timestamp: AwareDatetime, request: Request):
        if request.headers.get("content-type") != "image/jpeg":
            raise HTTPException(415, "JPEG required")
        buf = bytearray()
        async for chunk in request.stream():
            if len(buf)+len(chunk) > 200000:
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
            count = db.execute("SELECT count(*),sum(session=?) FROM frames", (str(sid),)).fetchone()
            if count[0] >= 1000 or (count[1] or 0) >= 100 or out.tell() > 200000:
                raise HTTPException(413, "Frame storage limit reached")
            db.execute("INSERT INTO frames VALUES(?,?,?,?,?)",
                       (str(sid), key, str(rid), timestamp.isoformat(), out.getvalue()))
        return dict(id=key, timestamp=timestamp.isoformat())

    @router.get("/frames/{key}")
    def image(sid: UUID, key: UUID):
        with db_for(sid) as db:
            row = db.execute("SELECT jpeg FROM frames WHERE session=? AND id=?",
                             (str(sid), str(key))).fetchone()
            if not row:
                raise HTTPException(404, "Frame missing")
            return Response(row[0], media_type="image/jpeg", headers={"Cache-Control": "no-store"})

    @router.delete("/frames/{key}")
    def delete(sid: UUID, key: UUID):
        with db_for(sid) as db:
            return {"deleted": db.execute("DELETE FROM frames WHERE session=? AND id=?",
                                          (str(sid), str(key))).rowcount}
    return router
