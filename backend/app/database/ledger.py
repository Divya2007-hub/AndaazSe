import json

from ..services.estimation import project
from .references import SQLiteCatalog


def initialize(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS estimate_settings(session TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE IF NOT EXISTS calibrations(
        id TEXT PRIMARY KEY,profile TEXT,ingredient TEXT,measure TEXT,quantity TEXT,unit TEXT,
        UNIQUE(profile,ingredient,measure));
    CREATE TABLE IF NOT EXISTS estimate_history(
        revision INTEGER PRIMARY KEY,session TEXT,proposal TEXT,data TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS estimate_index ON estimate_history(session,proposal);
    """)
    SQLiteCatalog(db).load()


def snapshot(db, sid, state, persist=True):
    key = (str(sid),)
    row = db.execute(
        "SELECT data FROM estimate_settings WHERE session=?", key
    ).fetchone()
    settings = json.loads(row[0]) if row else {}
    profile = [
        dict(zip(("id", "ingredient", "measure", "quantity", "unit"), r, strict=True))
        for r in db.execute(
            "SELECT id,ingredient,measure,quantity,unit FROM calibrations WHERE profile=?",
            (settings.get("profile"),),
        )
    ]
    unknown = [
        dict(json.loads(data), id=pid)
        for pid, data in db.execute(
            "SELECT id,data FROM reasoning WHERE session=? AND outcome='unknown' ORDER BY rowid",
            key,
        )
    ]
    observations = [
        json.loads(x[0])
        for x in db.execute(
            "SELECT data FROM observations WHERE session=? ORDER BY rowid DESC LIMIT 15",
            key,
        )
    ]
    for p in state["context"]["pending"]:
        for obs in observations:
            if (
                not obs["uncertain"]
                and obs["count"]
                and obs["ingredient"] == p["ingredient"]
                and obs["segment"] in p["segment_ids"]
                and all(f["id"] in p["evidence"] for f in obs["frames"])
            ):
                p["visual_count"] = obs["count"]
                break
    result = project(state, SQLiteCatalog(db).all(), settings, profile, unknown)
    revisions = {}
    for rev, pid, data, stamp in db.execute(
        "SELECT revision,proposal,data,created FROM estimate_history WHERE session=? ORDER BY revision",
        key,
    ):
        revisions.setdefault(pid, []).append(
            dict(json.loads(data), revision=rev, created=stamp)
        )
    if persist:
        for pid, item in result["estimates"].items():
            previous = revisions.setdefault(pid, [])
            if previous and all(
                previous[-1].get(k) == v
                for k, v in item.items()
                if k != "session_version"
            ):
                continue
            rev, stamp = db.execute(
                "INSERT INTO estimate_history(session,proposal,data) VALUES(?,?,?) "
                "RETURNING revision,created",
                (*key, pid, json.dumps(item)),
            ).fetchone()
            previous.append(dict(item, revision=rev, created=stamp))
    result["revisions"] = revisions
    return result
