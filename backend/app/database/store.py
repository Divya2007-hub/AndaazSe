import sqlite3
from contextlib import closing
from uuid import uuid4

from ..services import memory
from ..agents.reference_tools import conversation_tool, reconstruction_tool
from ..services.engine import reconstruct
from . import ledger


class Store:
    def __init__(self, path, published=None):
        self.published = published
        self.path = path
        with closing(sqlite3.connect(path)) as db:
            ledger.initialize(db)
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

    def state(self, sid, event=None, persist=True):
        key = (str(sid),)
        with closing(sqlite3.connect(self.path)) as db, db:
            if event:
                db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT id FROM sessions WHERE id=?", key).fetchone():
                raise LookupError("Session not found")
            events = memory.history(db, sid)
            state = (
                memory.write(db, sid, events, event)
                if event
                else reconstruct(sid, events)
            )
            state["context"] = memory.context(db, sid, state)
            if state["complete"]:
                state["conversation"] = conversation_tool(db, sid, state)
            state["estimation"] = ledger.snapshot(db, sid, state, persist, self.published)
            if state["complete"]:
                state["reconciliation"] = reconstruction_tool(db, sid, state)()
                state.pop("conversation", None)
                if db.execute("SELECT 1 FROM sqlite_master WHERE name='segment_details'").fetchone():
                    language = db.execute(
                        """SELECT d.language FROM segments s JOIN segment_details d ON d.id=s.id
                           WHERE s.session=? AND d.language IS NOT NULL
                           GROUP BY d.language ORDER BY SUM(length(s.text)) DESC LIMIT 1""", key
                    ).fetchone()
                    if language:
                        state["recording_language"] = language[0]
            return state
