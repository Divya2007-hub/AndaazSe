import json
import os

from ..models.events import Entry
from .engine import reconstruct
from .language import NAMES


def initialize(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS reasoning(
        id TEXT PRIMARY KEY,session TEXT,segment TEXT,provider TEXT,data TEXT,
        outcome TEXT,decision TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS reasoning_session ON reasoning(session,segment);
    CREATE TABLE IF NOT EXISTS dishes(session TEXT PRIMARY KEY,name TEXT);
    """)


def history(db, sid):
    return [
        Entry.model_validate_json(r[0])
        for r in db.execute(
            "SELECT payload FROM events WHERE session=? ORDER BY seq", (str(sid),)
        )
    ]


def write(db, sid, events, event):
    status = {"plan": "planned", "suggest": "suggested"}.get(event.action, "confirmed")
    entry = Entry(session_id=sid, status=status, **event.model_dump())
    next_state = reconstruct(sid, events + [entry])
    db.execute(
        "INSERT INTO events(id,session,payload) VALUES (?,?,?)",
        (str(entry.id), str(sid), entry.model_dump_json()),
    )
    events.append(entry)
    return next_state


def context(db, sid, state):
    key = (str(sid),)
    dish = db.execute("SELECT name FROM dishes WHERE session=?", key).fetchone()
    rows = db.execute(
        """SELECT r.id,r.data,r.outcome,r.provider,s.timestamp,s.id,s.text
        FROM reasoning r JOIN segments s ON s.id=r.segment
        WHERE r.session=? AND r.outcome!='superseded' ORDER BY r.rowid""",
        key,
    )
    pending, recent, names = [], {}, {}
    stages = []
    active = []
    for e in state["history"]:
        if e.action == "undo":
            active.pop()
        else:
            active.append(e)
    step_ids = {str(e.id) for e in active if e.action in ("instruction", "cue")}
    provider = (
        "Local rules"
        if os.getenv("ANDAAZ_PROVIDER", "local") == "local"
        else "Awaiting first extraction"
    )
    focus = None
    stamp = ""
    for pid, data, outcome, provider, stamp, segment, text in rows:
        item = json.loads(data)
        if segment not in recent:
            recent[segment] = dict(
                id=segment, text=text[:240], kind=item["action"], names=[]
            )
        if outcome == "dismissed":
            continue
        if item["ingredient"]:
            names[item["ingredient"]] = True
            recent[segment]["names"].append(item["ingredient"])
        if pid in step_ids:
            stages.append(
                dict(
                    id=pid,
                    timestamp=stamp,
                    segment=segment,
                    evidence=item["evidence"],
                    text=item["phrase"],
                )
            )
        if outcome == "pending":
            pending.append(dict(item, id=pid, timestamp=stamp, original=text))
    turns = list(recent.values())[-5:]
    if (
        turns
        and len(turns[-1]["names"]) == 1
        and turns[-1]["kind"] not in ("negative", "ignore")
    ):
        focus = turns[-1]["names"][0]
    elif not turns and state["lots"]:
        focus = state["lots"][-1]["ingredient"]
    if state["history"]:
        latest = state["history"][-1]
        if (
            latest.action == "add"
            and latest.source == "manual"
            and not db.execute(
                "SELECT 1 FROM reasoning WHERE id=?", (str(latest.id),)
            ).fetchone()
        ):
            if not turns or latest.timestamp.isoformat() > stamp:
                focus = latest.ingredient
    for x in state["lots"]:
        names[x["ingredient"]] = True
    existing = {x[0] for x in db.execute("SELECT id FROM frames WHERE session=?", key)}
    for item in pending + stages:
        item["evidence"] = [k for k in item["evidence"] if k in existing]
    return dict(
        step_evidence=stages,
        dish=dish[0] if dish else None,
        provider=provider,
        focus=focus,
        mentioned=list(names),
        aliases={k: NAMES[k] for k in names if k in NAMES},
        recent=turns,
        pending=pending,
        version=len(state["history"]),
        complete=state["complete"],
        stages=[e.transcript for e in active if e.action in ("instruction", "cue")][
            -8:
        ],
        corrections=[str(e.id) for e in state["history"] if e.action == "correct"][-8:],
        evidence=[
            r[0]
            for r in db.execute(
                "SELECT id FROM frames WHERE session=? ORDER BY rowid DESC LIMIT 6", key
            )
        ],
        lots=state["lots"],
        plans=[
            dict(
                id=str(e.id),
                ingredient=e.ingredient,
                quantity=str(e.quantity),
                unit=e.unit,
            )
            for e in state["planned"]
        ],
    )


def compact(ctx):
    return {
        **ctx,
        "step_evidence": ctx["step_evidence"][-3:],
        "lots": ctx["lots"][-20:],
        "plans": ctx["plans"][-10:],
        "pending": [
            {k: v for k, v in x.items() if k not in ("original", "summary")}
            for x in ctx["pending"][-10:]
        ],
        "mentioned": ctx["mentioned"][-30:],
        "aliases": {
            k: ctx["aliases"][k] for k in ctx["mentioned"][-30:] if k in ctx["aliases"]
        },
        "stages": [s[:180] for s in ctx["stages"]],
    }
