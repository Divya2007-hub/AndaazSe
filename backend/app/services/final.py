"""Build method and evidence indexes from the same replay as ingredient totals."""

import json
from datetime import UTC, datetime, timezone


def reconcile(db, sid, state):
    key = (str(sid),)
    rows = []
    links = {}
    for pid, raw, segment in db.execute(
        "SELECT id,data,segment FROM reasoning WHERE session=?", key
    ):
        p = json.loads(raw)
        links[pid] = {
            "segments": p.get("segment_ids") or [segment],
        }

    def add(stamp, kind, text, identity, **extra):
        dt = datetime.fromisoformat(str(stamp))
        if not dt.tzinfo:
            dt = dt.replace(tzinfo=UTC)
        rows.append(
            dict(
                timestamp=dt.astimezone(UTC).isoformat(),
                kind=kind,
                text=text,
                id=str(identity),
                **extra,
            )
        )

    spoken = {}
    for rid, stamp, source, original, text in db.execute(
        "SELECT id,timestamp,source,original,text FROM segments WHERE session=?", key
    ):
        add(stamp, source, original, rid)
        spoken[rid] = rows[-1]["timestamp"]
        if original != text:
            add(stamp, "edited transcript", text, rid)
    for pid, items in state["estimation"]["revisions"].items():
        for r in items:
            add(
                r["created"],
                "estimate",
                f"#{r['revision']} {r['phrase']} · {r['source']} "
                + "–".join(r.get("range", []))
                + " "
                + r.get("unit", ""),
                pid,
                ingredient=r.get("ingredient"),
                **links.get(pid, {}),
            )
    active = []
    for e in state["history"]:
        if e.action == "undo":
            active.pop()
        else:
            active.append(e)
        add(
            e.timestamp,
            e.action,
            e.transcript,
            e.id,
            target=str(e.target) if e.target else None,
            ingredient=e.ingredient,
            quantity=str(e.quantity) if e.quantity else None,
            unit=e.unit,
            replacement=e.replacement,
            **links.get(str(e.id), {}),
        )

    def assemble():
        return build(state, links, rows, spoken, active)

    return assemble


def build(state, links, rows, spoken, active):
    lots = {lot["id"]: lot for lot in state["lots"]}
    method = []

    def when(eid, stamp):
        return next(
            (spoken[s] for s in links.get(eid, {}).get("segments", []) if s in spoken),
            stamp,
        )

    for e in active:
        eid = str(e.id)
        if eid in lots:
            lot = lots[eid]
            label = "About " if lot["estimated"] else ""
            text = f"Add {label.lower()}{lot['quantity']} {lot['unit']} {lot['ingredient']}"
        elif e.action in ("instruction", "cue"):
            text = e.transcript
        else:
            continue
        method.append(
            {
                "id": eid,
                "text": text,
                "kind": e.action,
                "timestamp": when(eid, e.timestamp.astimezone(UTC).isoformat()),
            }
        )
    for item in state["estimation"]["unknown"]:
        pid = item["id"]
        method.append(
            {
                "id": pid,
                "text": item["phrase"] + " (quantity unknown)",
                "kind": "unknown",
                "timestamp": when(pid, ""),
            }
        )
    method.sort(key=lambda item: item["timestamp"])
    from .spoken import cue_types

    for sequence, item in enumerate(method, 1):
        item.update(sequence=sequence, cues=cue_types(item["text"]))
    warnings = []
    if not method:
        warnings.append("No cooking method captured.")
    if not state["ingredients"] and not state["estimation"]["variables"]:
        warnings.append("No measured ingredients captured.")
    unresolved = {
        str(x["id"]): x
        for x in state["estimation"]["unknown"] + state["context"]["pending"]
    }
    for variable in state["estimation"].get("variables", []):
        key = str(variable["id"])
        if variable["status"] in {"PENDING", "NEEDS_CONFIRMATION"}:
            unresolved.setdefault(key, variable)
        elif variable["status"] == "CONFIRMED":
            unresolved.pop(key, None)
    if unresolved:
        warnings.append("Unresolved measurements need review.")
    if any(x.get("incompatible") for x in state["estimation"]["ledger"].values()):
        warnings.append("Check inconsistent units.")
    return {
        "method": method,
        "warnings": warnings,
        "timeline": sorted(rows, key=lambda r: r["timestamp"]),
        "unresolved": list(unresolved.values()),
    }
