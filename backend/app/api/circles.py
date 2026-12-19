"""Private cookbook circles. A membership alone never grants access to a recording."""
import hashlib
import json
import secrets
import sqlite3
import time
from contextlib import closing
from uuid import uuid4

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from .library import snapshot
from ..integrations.cloud import Cloud
from .cloud import stream_recording


class Join(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    alias: str = Field(min_length=1, max_length=32)
    code: str = Field(min_length=1, max_length=64)


class Selection(BaseModel):
    recipes: dict[str, bool] = Field(max_length=500)


def digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


def install(app, connection, directory, owner):
    with connection() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS circles(id TEXT PRIMARY KEY, title TEXT, host TEXT);
        CREATE TABLE IF NOT EXISTS circle_members(
          circle TEXT, uid TEXT, alias TEXT, ref TEXT UNIQUE, PRIMARY KEY(circle,uid));
        CREATE INDEX IF NOT EXISTS circle_user ON circle_members(uid);
        CREATE TABLE IF NOT EXISTS circle_invites(
          circle TEXT PRIMARY KEY, digest TEXT UNIQUE, expires INTEGER);
        CREATE TABLE IF NOT EXISTS circle_shares(
          circle TEXT, uid TEXT, source TEXT, ref TEXT UNIQUE, clips TEXT,
          PRIMARY KEY(circle,uid,source));
        CREATE INDEX IF NOT EXISTS circle_source ON circle_shares(uid,source);
        """)

    def account(request):
        user = owner(request.state.token)
        if not user:
            raise HTTPException(401, "Sign in to use circles")
        return user[0]

    def access(db, cid, uid):
        row = db.execute("""SELECT host,title FROM circles c JOIN circle_members m
            ON m.circle=c.id WHERE c.id=? AND m.uid=?""", (cid, uid)).fetchone()
        if not row:
            raise HTTPException(404, "Circle unavailable")
        return row

    def kitchen(uid):
        path = directory / (uid + ".sqlite")
        return closing(sqlite3.connect(path.as_uri()+"?mode=ro", uri=True))

    def clips(db, sid):
        return [r[0] for r in db.execute(
            "SELECT recording FROM audio_objects WHERE session=? ORDER BY rowid", (sid,))]

    @app.get("/library/circles")
    def index(request: Request):
        uid = account(request)
        with connection() as db:
            return [dict(id=cid, title=name) for cid, name in db.execute(
                "SELECT id,title FROM circles JOIN circle_members ON circle=id WHERE uid=? ORDER BY circles.rowid DESC", (uid,))]

    @app.post("/library/circles")
    def create(body: Join, request: Request, join: bool = False):
        uid = account(request)
        with connection() as db, db:
            db.execute("BEGIN IMMEDIATE")
            if join:
                row = db.execute("SELECT circle FROM circle_invites WHERE digest=? AND expires>?",
                                 (digest(body.code), time.time())).fetchone()
                if not row:
                    raise HTTPException(404, "Invite expired, invalid or already used")
                cid = row[0]
                db.execute("DELETE FROM circle_invites WHERE circle=?", (cid,))
            else:
                cid = uuid4().hex
                db.execute("INSERT INTO circles VALUES(?,?,?)", (cid, body.code, uid))
            try:
                db.execute("INSERT INTO circle_members VALUES(?,?,?,?)", (cid, uid, body.alias, uuid4().hex))
            except sqlite3.IntegrityError:
                raise HTTPException(409, "Already a member") from None
            return dict(id=cid)

    @app.post("/library/circles/{cid}/invite")
    def invite(cid: str, request: Request, revoke: bool = False):
        uid = account(request)
        with connection() as db, db:
            db.execute("BEGIN IMMEDIATE")
            if access(db, cid, uid)[0] != uid:
                raise HTTPException(403, "Only the host can invite")
            db.execute("DELETE FROM circle_invites WHERE circle=?", (cid,))
            code = "" if revoke else secrets.token_urlsafe(24)
            if code:
                db.execute("INSERT INTO circle_invites VALUES(?,?,?)", (cid, digest(code), time.time()+86400))
            return dict(code=code)

    @app.delete("/library/circles/{cid}/{ref}")
    def remove(cid: str, ref: str, request: Request):
        uid = account(request)
        with connection() as db, db:
            db.execute("BEGIN IMMEDIATE")
            host, _ = access(db, cid, uid)
            row = db.execute("SELECT uid FROM circle_members WHERE circle=? AND ref=?", (cid, ref)).fetchone()
            if not row or uid not in (host, row[0]):
                raise HTTPException(403, "Cannot remove this member")
            if row[0] == host:
                for table in ("circle_invites", "circle_members", "circle_shares"):
                    db.execute(f"DELETE FROM {table} WHERE circle=?", (cid,))
                db.execute("DELETE FROM circles WHERE id=?", (cid,))
            else:
                db.execute("DELETE FROM circle_members WHERE circle=? AND uid=?", (cid, row[0]))
                db.execute("DELETE FROM circle_shares WHERE circle=? AND uid=?", (cid, row[0]))
            return dict(ok=True)

    @app.put("/library/circles/{cid}")
    def share(cid: str, request: Request, body: Selection):
        uid = account(request)
        with connection() as db, db:
            db.execute("BEGIN IMMEDIATE")
            access(db, cid, uid)
            old = dict(db.execute("SELECT source,ref FROM circle_shares WHERE circle=? AND uid=?", (cid, uid)))
            db.execute("DELETE FROM circle_shares WHERE circle=? AND uid=?", (cid, uid))
            with kitchen(uid) as private:
                for sid, voice in body.recipes.items():
                    if not private.execute("SELECT 1 FROM recipes WHERE id=?", (sid,)).fetchone():
                        raise HTTPException(404, "Recipe unavailable")
                    keys = clips(private, sid) if voice else []
                    if voice and not keys:
                        raise HTTPException(409, "Recording unavailable")
                    db.execute("INSERT INTO circle_shares VALUES(?,?,?,?,?)",
                               (cid, uid, sid, old.get(sid, uuid4().hex), json.dumps(keys)))
            return dict(ok=True)

    @app.get("/library/circles/{cid}")
    def shelf(cid: str, request: Request):
        uid = account(request)
        with connection() as db:
            db.execute("BEGIN")
            host, title = access(db, cid, uid)
            members, selected = [], {}
            for member, alias, ref, cover in db.execute("""SELECT m.uid,m.alias,m.ref,b.design
                FROM circle_members m LEFT JOIN books b ON b.owner=m.uid WHERE circle=? ORDER BY m.rowid""", (cid,)):
                design = json.loads(cover) if cover else dict(title=alias + "’s kitchen", color="olive", cover="chai")
                design["author"] = alias
                recipes = []
                shares = {s:(k,json.loads(c)) for s,k,c in db.execute(
                    "SELECT source,ref,clips FROM circle_shares WHERE circle=? AND uid=?", (cid, member))}
                if not shares and member != uid:
                    design = dict(title=alias + "’s kitchen", author=alias, color="olive", cover="chai")
                if shares:
                    with kitchen(member) as private:
                        for sid, data in private.execute("SELECT id,data FROM recipes ORDER BY rowid"):
                            if sid not in shares:
                                continue
                            key, keys = shares[sid]
                            if member == uid:
                                selected[sid] = bool(keys)
                            recipe = snapshot(json.loads(data), key)
                            recipe["voice"] = [i for i,k in enumerate(keys) if k in clips(private, sid)]
                            recipes.append(recipe)
                members.append(dict(ref=ref, mine=member==uid, host=member==host, recipes=recipes, **design))
            return dict(title=title, host=uid==host, members=members, selected=selected)

    @app.get("/library/circles/{cid}/voice/{ref}/{index}")
    def audio(cid: str, ref: str, index: int, request: Request):
        uid = account(request)
        with connection() as db:
            db.execute("BEGIN")
            access(db, cid, uid)
            row = db.execute("SELECT uid,source,clips FROM circle_shares WHERE circle=? AND ref=?", (cid, ref)).fetchone()
            if not row or not 0 <= index < len(json.loads(row[2])):
                raise HTTPException(404, "Recording unavailable")
            member, sid, keys = row
            with kitchen(member) as private:
                clip = private.execute("""SELECT object_key,mime FROM audio_objects WHERE session=? AND recording=?
                    AND EXISTS(SELECT 1 FROM recipes WHERE id=?)""", (sid, json.loads(keys)[index], sid)).fetchone()
            if not clip:
                raise HTTPException(404, "Recording removed")
        return stream_recording(Cloud(directory / (member + ".sqlite")), clip, request)
