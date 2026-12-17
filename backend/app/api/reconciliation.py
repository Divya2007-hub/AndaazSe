import asyncio
import json
from collections import defaultdict
from uuid import UUID, uuid4

from fastapi import HTTPException

from ..agents.cooking import orchestrate
from ..integrations.vision import observe
from ..models.context import Decision, Proposal, Request
from ..models.events import Event
from ..services import memory
from ..services.engine import reconstruct


def present(db, row):
    items = db.execute(
        "SELECT id,data,outcome,provider FROM reasoning WHERE segment=? "
        "AND outcome!='superseded' ORDER BY rowid",
        (row["id"],),
    )
    proposals = [
        dict(json.loads(data), id=key, outcome=status, provider=provider)
        for key, data, status, provider in items
    ]
    if not proposals:
        from ..services.parser import parse

        return dict(row, proposal=parse(row["text"]), proposals=[])
    first = next((x for x in proposals if x["action"] == "completion"), proposals[0])
    kind = "unresolved" if first["status"] == "unresolved" else first["action"]
    return dict(row, proposal=dict(first, kind=kind), proposals=proposals)


def commit(db, sid, pid, proposal, source, events, decision):
    p = proposal
    if decision.revision is not None:
        latest = db.execute(
            "SELECT revision,data FROM estimate_history WHERE proposal=? AND session=? ORDER BY revision DESC LIMIT 1",
            (str(pid), str(sid)),
        ).fetchone()
        if not latest or latest[0] != decision.revision:
            raise HTTPException(409, "Estimate changed. Review the latest version.")
        estimate = json.loads(latest[1])
        if (
            not estimate.get("quantity")
            or not decision.estimated
            or str(decision.quantity) != estimate["quantity"]
            or decision.unit != estimate["unit"]
        ):
            raise HTTPException(422, "Invalid estimate acceptance")
    if decision.keep_unknown:
        if p.action != "add" or p.quantity:
            raise HTTPException(422, "Only unresolved additions can be kept unknown")
        outcome = "unknown"
    elif decision.dismiss:
        outcome = "dismissed"
    else:
        if p.action in ("negative", "ignore", "fragment", "completion"):
            raise HTTPException(422, "Not an ingredient or step")
        state = reconstruct(sid, events)
        if state["complete"]:
            memory.write(
                db,
                sid,
                events,
                Event(
                    action="undo",
                    target=state["latest"],
                    transcript="Reopen for review",
                    source="system",
                ),
            )
        event = Event(
            id=pid,
            action=p.action,
            transcript=p.phrase,
            source="speech" if source == "speech" else "manual",
            ingredient=decision.ingredient or p.ingredient,
            replacement=p.replacement,
            quantity=decision.quantity or p.quantity,
            unit=decision.unit or p.unit,
            estimated=decision.estimated,
            target=p.target,
        )
        memory.write(db, sid, events, event)
        if state["complete"]:
            memory.write(
                db,
                sid,
                events,
                Event(action="complete", source="system", transcript="Review updated"),
            )
        outcome = "accepted"
    db.execute(
        "UPDATE reasoning SET outcome=?,decision=? WHERE id=?",
        (outcome, decision.model_dump_json(), str(pid)),
    )
    db.execute(
        """UPDATE segments SET processed=1 WHERE id=(SELECT segment FROM reasoning WHERE id=?)
               AND NOT EXISTS(SELECT 1 FROM reasoning WHERE segment=segments.id AND outcome='pending')""",
        (str(pid),),
    )


def install(router, db_for, read, broadcast, check_recording, Segment, Text, cloud):
    locks = defaultdict(asyncio.Lock)

    def fetch(db, sid, key):
        row = db.execute(
            "SELECT * FROM segments WHERE session=? AND id=?", (str(sid), str(key))
        ).fetchone()
        if not row:
            raise HTTPException(404, "Segment not found")
        return present(db, row)

    async def process(sid, body, edit=False):
        key = str(body.id)
        with db_for(sid) as db:
            if body.recording:
                check_recording(db, sid, body.recording)
            if (
                not edit
                and db.execute("SELECT 1 FROM segments WHERE id=?", (key,)).fetchone()
            ):
                return fetch(db, sid, key)
            evidence = [
                x[0]
                for x in db.execute(
                    """SELECT id FROM frames WHERE session=? AND
                abs(julianday(timestamp)-julianday(?))*86400<=15 ORDER BY rowid DESC LIMIT 6""",
                    (str(sid), body.timestamp.isoformat()),
                )
            ]
        state = read(sid)
        if state["complete"] and not edit:
            raise HTTPException(409, "Session already completed")
        req = Request(
            segment_id=key,
            text=body.text,
            evidence=evidence,
            context=memory.compact(state["context"]),
        )
        if cloud.consent(sid).vision and not edit:
            await asyncio.sleep(0.35)
            with db_for(sid) as db:
                req.evidence = [
                    UUID(x[0])
                    for x in db.execute(
                        "SELECT id FROM frames WHERE session=? AND abs(julianday(timestamp)-julianday(?))*86400<=15 ORDER BY rowid DESC LIMIT 6",
                        (str(sid), body.timestamp.isoformat()),
                    )
                ]
            await asyncio.to_thread(
                observe, cloud, sid, req, state, body.timestamp.isoformat()
            )
        result, provider = await asyncio.to_thread(orchestrate, cloud, sid, req, state)
        with db_for(sid) as db:
            db.execute("BEGIN IMMEDIATE")
            events = memory.history(db, sid)
            if len(events) != len(state["history"]):
                raise HTTPException(409, "Recipe changed during extraction. Retry.")
            if edit:
                db.execute(
                    "UPDATE segments SET text=?,processed=0 WHERE session=? AND id=?",
                    (body.text, str(sid), key),
                )
                db.execute(
                    "UPDATE reasoning SET outcome='superseded' WHERE segment=?", (key,)
                )
            else:
                db.execute(
                    "INSERT INTO segments(session,id,recording,timestamp,source,original,text)"
                    " VALUES(?,?,?,?,?,?,?)",
                    (
                        str(sid),
                        key,
                        str(body.recording) if body.recording else None,
                        body.timestamp.isoformat(),
                        body.source,
                        body.text,
                        body.text,
                    ),
                )
            if result.dish and not (
                result.dish == "halwa" and state["context"]["dish"]
            ):
                db.execute(
                    "INSERT OR REPLACE INTO dishes VALUES(?,?)", (str(sid), result.dish)
                )
            current_frames = [
                x[0]
                for x in db.execute(
                    """SELECT id FROM frames WHERE session=? AND
                abs(julianday(timestamp)-julianday(?))*86400<=15 ORDER BY rowid DESC LIMIT 6""",
                    (str(sid), body.timestamp.isoformat()),
                )
            ]
            for p in result.events:
                p.evidence = [UUID(x) for x in current_frames]
                if edit and p.action not in (
                    "ignore",
                    "negative",
                    "fragment",
                    "completion",
                ):
                    p.review = True
                    p.status = "suggested" if p.quantity else "unresolved"
                pid = str(uuid4())
                if p.supersedes:
                    db.execute(
                        "UPDATE reasoning SET outcome='superseded' WHERE session=? AND id=? "
                        "AND outcome='pending'",
                        (str(sid), str(p.supersedes)),
                    )
                ignored = p.action in ("ignore", "negative", "fragment", "completion")
                db.execute(
                    "INSERT INTO reasoning(id,session,segment,provider,data,outcome) VALUES(?,?,?,?,?,?)",
                    (
                        pid,
                        str(sid),
                        key,
                        provider,
                        p.model_dump_json(),
                        "noted" if ignored else "pending",
                    ),
                )
                if not ignored and not p.review and not edit:
                    try:
                        commit(db, sid, pid, p, body.source, events, Decision())
                    except ValueError:
                        p.review = True
                        p.status = "suggested"
                        p.summary = "Check the units against existing additions."
                        db.execute(
                            "UPDATE reasoning SET data=? WHERE id=?",
                            (p.model_dump_json(), pid),
                        )
            row = fetch(db, sid, key)
        await broadcast(sid, read(sid))
        return row

    @router.post("/segments")
    async def save(sid: UUID, body: Segment):
        async with locks[sid]:
            return await process(sid, body)

    @router.patch("/segments/{key}")
    async def correct(sid: UUID, key: UUID, body: Text):
        async with locks[sid]:
            with db_for(sid) as db:
                old = fetch(db, sid, key)
                if old["processed"] or any(
                    p["outcome"] == "accepted" for p in old["proposals"]
                ):
                    db.execute(
                        "UPDATE segments SET text=? WHERE session=? AND id=?",
                        (body.text, str(sid), str(key)),
                    )
                    row = fetch(db, sid, key)
                else:
                    row = None
            if row:
                await broadcast(sid, read(sid))
                return row
            return await process(sid, Segment(**{**old, "text": body.text}), True)

    async def decide(sid, decision, pid=None, key=None):
        async with locks[sid]:
            with db_for(sid) as db:
                db.execute("BEGIN IMMEDIATE")
                if key:
                    row = fetch(db, sid, key)
                    pending = [p for p in row["proposals"] if p["outcome"] == "pending"]
                    if not pending:
                        return row
                    if len(pending) != 1:
                        raise HTTPException(409, "Review each proposal separately")
                    pid = pending[0]["id"]
                item = db.execute(
                    """SELECT r.data,r.segment,s.source,r.outcome FROM reasoning r
                    JOIN segments s ON r.segment=s.id WHERE r.session=? AND r.id=?""",
                    (str(sid), str(pid)),
                ).fetchone()
                if not item:
                    raise HTTPException(404, "Proposal not found")
                if item[3] == "pending":
                    try:
                        commit(
                            db,
                            sid,
                            pid,
                            Proposal.model_validate_json(item[0]),
                            item[2],
                            memory.history(db, sid),
                            decision,
                        )
                    except ValueError as exc:
                        raise HTTPException(422, str(exc))
                row = fetch(db, sid, item[1])
            state = await broadcast(sid, read(sid))
            return row if key else state

    @router.post("/segments/{key}/confirm")
    async def confirm(sid: UUID, key: UUID):
        return await decide(sid, Decision(), key=key)

    @router.post("/proposals/{pid}")
    async def resolve(sid: UUID, pid: UUID, body: Decision):
        return await decide(sid, body, pid=pid)

    @router.get("/reasoning")
    def audit(sid: UUID):
        with db_for(sid) as db:
            return [
                {
                    **dict(r),
                    "data": json.loads(r["data"]),
                    "decision": json.loads(r["decision"]) if r["decision"] else None,
                }
                for r in db.execute(
                    "SELECT * FROM reasoning WHERE session=? ORDER BY rowid",
                    (str(sid),),
                )
            ]
