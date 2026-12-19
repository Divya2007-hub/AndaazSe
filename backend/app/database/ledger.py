import json

from ..services.estimation import project
from .references import SQLiteCatalog


def initialize(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS conversation_results(session TEXT PRIMARY KEY, digest TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS direction_edits(session TEXT,id TEXT,data TEXT,PRIMARY KEY(session,id));
    CREATE TABLE IF NOT EXISTS adjustments(profile TEXT,ingredient TEXT,percent INTEGER,PRIMARY KEY(profile,ingredient));
    CREATE TABLE IF NOT EXISTS profiles(name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS preferences(profile TEXT,dish TEXT,ingredient TEXT,quantity TEXT,unit TEXT,event TEXT,PRIMARY KEY(profile,dish,ingredient));
    CREATE TABLE IF NOT EXISTS estimate_settings(session TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE IF NOT EXISTS calibrations(
        id TEXT PRIMARY KEY,profile TEXT,ingredient TEXT,measure TEXT,quantity TEXT,unit TEXT,
        UNIQUE(profile,ingredient,measure));
    CREATE TABLE IF NOT EXISTS estimate_history(
        revision INTEGER PRIMARY KEY,session TEXT,proposal TEXT,data TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS estimate_index ON estimate_history(session,proposal);
    """)
    SQLiteCatalog(db).load()


def snapshot(db, sid, state, persist=True, published=None):
    key = (str(sid),)
    row = db.execute(
        "SELECT data FROM estimate_settings WHERE session=?", key
    ).fetchone()
    settings = json.loads(row[0]) if row else {}
    settings["adjustments"] = dict(
        db.execute(
            "SELECT ingredient,percent FROM adjustments WHERE profile=?",
            (settings.get("profile"),),
        )
    )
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
    settings["edits"]={k:json.loads(raw) for k,raw in db.execute("SELECT id,data FROM direction_edits WHERE session=?",key)}
    result = project(state, SQLiteCatalog(db).all(), settings, profile, unknown, published)
    # A private, confirmed past ratio is separate from the published average.
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recipes'").fetchone():
        anchor=result["main"]
        scale=result["ledger"].get(anchor,{})
        if anchor and scale.get("confirmed") and scale.get("confirmed")!="0":
            from decimal import Decimal
            for raw, in db.execute("SELECT data FROM recipes WHERE id<>?",key):
                previous=json.loads(raw).get("estimation",{})
                if previous.get("dish")!=result["dish"]:continue
                old=previous["ledger"]
                base=old.get(anchor,{})
                if base.get("unit")!=scale.get("unit") or not Decimal(base.get("confirmed",0)) or Decimal(base.get("estimated",0)) or base.get("unknown"):continue
                for ingredient,current in result["ledger"].items():
                    source=old.get(ingredient,{})
                    if ingredient!=anchor and current.get("unit")==source.get("unit") and Decimal(source.get("confirmed",0)) and not Decimal(source.get("estimated",0)) and not source.get("unknown"):
                        current.setdefault("history",[]).append(str(round(Decimal(source["confirmed"])*Decimal(scale["confirmed"])/Decimal(base["confirmed"]),2)))
    result["profiles"] = [
        r[0] for r in db.execute("SELECT name FROM profiles ORDER BY name")
    ]
    result["preferences"] = [
        dict(dish=d, ingredient=i, quantity=q, unit=u, event=e)
        for d, i, q, u, e in db.execute(
            "SELECT dish,ingredient,quantity,unit,event FROM preferences WHERE profile=?",
            (settings.get("profile"),),
        )
    ]
    revisions = {}
    for rev, pid, data, stamp in db.execute(
        "SELECT revision,proposal,data,created FROM estimate_history WHERE session=? ORDER BY revision",
        key,
    ):
        revisions.setdefault(pid, []).append(
            dict(json.loads(data), revision=rev, created=stamp)
        )
    if persist:
        tracked=dict(result["estimates"])
        for variable in result["variables"]:
            pid=variable["id"]
            tracked[pid]=dict(tracked.get(pid,{}),variable=variable)
            tracked[pid].setdefault("phrase",variable["original_expression"])
            tracked[pid].setdefault("source",variable["explanation"])
        for pid, item in tracked.items():
            previous = revisions.setdefault(pid, [])
            if previous and all(
                previous[-1].get(k) == v
                for k, v in item.items()
                if k != "session_version"
            ):
                continue
            rev, stamp = db.execute(
                "INSERT INTO estimate_history(session,proposal,data,created) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) "
                "RETURNING revision,created",
                (*key, pid, json.dumps(item)),
            ).fetchone()
            previous.append(dict(item, revision=rev, created=stamp))
    result["revisions"] = revisions
    return result
