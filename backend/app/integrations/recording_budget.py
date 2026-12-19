"""Shared production allowance across per-user workspaces, in UTC months."""
import math
import os
import sqlite3
import time
from contextlib import closing, contextmanager
from pathlib import Path


class RecordingLimit(RuntimeError):
    pass


@contextmanager
def recording_budget(workspace, seconds):
    if os.getenv("ANDAAZ_ENV") != "production":
        yield seconds
        return

    cap = int(os.getenv("MONTHLY_STREAM_SECONDS", "3000"))
    period = time.strftime("%Y-%m", time.gmtime())
    path = Path(workspace).parent / "recording-budget.sqlite"
    # Reserve before connecting. A crash leaves the reservation charged.
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS usage(month TEXT PRIMARY KEY, seconds INTEGER)")
        db.execute("INSERT OR IGNORE INTO usage VALUES (?,0)", (period,))
        used = db.execute("SELECT seconds FROM usage WHERE month=?", (period,)).fetchone()[0]
        # Include the worker's final transcript wait and minimum billing interval.
        reserved = max(15, math.ceil(seconds) + 12)
        if cap - used < reserved:
            raise RecordingLimit("Monthly transcription allowance reached")
        db.execute("UPDATE usage SET seconds=seconds+? WHERE month=?", (reserved, period))

    start = time.monotonic()
    try:
        yield seconds
    finally:
        elapsed = max(15, math.ceil(time.monotonic() - start))
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("UPDATE usage SET seconds=seconds+? WHERE month=?", (elapsed - reserved, period))
