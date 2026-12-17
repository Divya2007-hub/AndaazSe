import sqlite3
from contextlib import closing
from uuid import uuid4

from ..models.events import Entry
from ..services.engine import reconstruct


class Store:
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS events(
                  seq INTEGER PRIMARY KEY, id TEXT UNIQUE, session TEXT, payload TEXT);
                CREATE INDEX IF NOT EXISTS timeline ON events(session, seq);
            """)

    def create(self):
        sid = uuid4()
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("INSERT INTO sessions VALUES (?)", (str(sid),))
        return reconstruct(sid, [])

    def state(self, sid, event=None):
        key = (str(sid),)
        with closing(sqlite3.connect(self.path)) as db, db:
            if event:
                db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT id FROM sessions WHERE id=?", key).fetchone():
                raise LookupError("Session not found")
            history = [Entry.model_validate_json(row[0]) for row in db.execute(
                "SELECT payload FROM events WHERE session=? ORDER BY seq", key)]
            if event:
                status = {"plan": "planned", "suggest": "suggested"}.get(event.action, "confirmed")
                entry = Entry(session_id=sid, status=status, **event.model_dump())
                history.append(entry)
                db.execute("INSERT INTO events(id,session,payload) VALUES (?,?,?)",
                           (str(entry.id), str(sid), entry.model_dump_json()))
            return reconstruct(sid, history)
