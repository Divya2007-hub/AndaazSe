"""Build method and evidence indexes from the same replay as ingredient totals."""

import json
from datetime import UTC, datetime, timezone


def reconcile(db, sid, state):
    key = (str(sid),)
    rows = []
    links = {}
    for pid, raw, segment in db.execute(
        "SELECT id,data,segment FROM reasoning WHERE session=? ORDER BY rowid", key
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
    conversation = state.get("conversation", {})
    steps = conversation.get("steps", [])
    parents = {step["parent"] for step in steps}
    method = [m for m in method if m["id"] not in parents]
    directions = {v["id"]: v for v in state["estimation"]["variables"]}
    for step in steps:
        direction = directions.get(step["id"], {})
        name = direction.get("ingredient") or step["ingredient"]
        text = step["text"]
        if name and not step["cue"]:
            import re

            if direction.get("status") == "CONFIRMED" and direction.get("quantity"):
                unit = direction["unit"]
                if (
                    unit in {"spoon", "bowl", "cup", "piece", "handful"}
                    and direction["quantity"] != "1"
                ):
                    unit += "s"
                if unit == "glass" and direction["quantity"] != "1":
                    unit = "glasses"
                text = f"Add {direction['quantity']} {unit} of {name}."
            elif re.search(r"more|थोड़[ीा] और|thod[ai] aur", text, re.I):
                text = f"Add a little more {name}."
            elif re.search(r"to taste|स्वाद|swad|swaad", text, re.I):
                text = f"Add {name} to taste."
            else:
                text = f"Add the {name}."
        method.append(
            dict(
                id=step["id"],
                text=text,
                kind="spoken",
                timestamp=when(step["parent"], step["timestamp"]),
            )
        )
    for p in state["context"]["pending"]:
        if p["id"] in conversation.get("covered", []):
            continue
        if p["action"] == "add" and p["ingredient"]:
            method.append(
                dict(
                    id=p["id"],
                    text=p["phrase"],
                    kind="spoken",
                    timestamp=when(p["id"], p["timestamp"]),
                )
            )
    order = {pid: index for index, pid in enumerate(links)}
    for step in steps:
        order[step["id"]] = order.get(step["parent"], len(order))
    method.sort(key=lambda item: (item["timestamp"], order.get(item["id"], len(order))))
    if conversation.get("model_steps"):
        speech_ids = set(conversation["speech_ids"])
        model_steps = conversation["model_steps"]
        covered = {step["segment"] for step in model_steps}
        represented = {step["id"]: step["segment"] for step in steps}

        def replaced(item):
            ids = set(links.get(item["id"], {}).get("segments", []))
            if item["id"] in represented:
                ids.add(represented[item["id"]])
            return bool(ids & speech_ids & covered)

        method = [item for item in method if not replaced(item)]
        method.extend(
            dict(step, kind="spoken", timestamp=spoken[step["segment"]])
            for step in model_steps
        )
        method.sort(key=lambda item: item["timestamp"])
    # A package description can be transcribed separately from its mass.
    import re

    for first, second in zip(method, method[1:]):
        a, b = first["text"], second["text"]
        if re.search(r"\bpack(?:et)?s?\b", a, re.I) and re.fullmatch(
            r"Add \d+(?:\.\d+)? (?:g|grams?|kg)(?: of)? [\w ]+[.]?", b, re.I
        ):
            from .language import clean, foods

            if foods(clean(b)) and set(foods(clean(b))) <= set(foods(clean(a))):
                second["package_description"] = True
    method = [step for step in method if not step.get("package_description")]
    if conversation.get("pressure"):
        import re

        for item in method:
            if re.search(
                r"open .*lid|open .*cooker|ढक्कन.*खोल|lid.*open|remove .*lid",
                item["text"],
                re.I,
            ):
                prefix = re.split(
                    r"open |remove (?:the )?lid|ढक्कन", item["text"], flags=re.I
                )[0].strip()
                guard = "Open the lid only after the cooker has fully depressurized, following its instructions."
                item["text"] = (
                    prefix + " "
                    if re.search(r"whistle|सीटी|heat|minute|मिनट", prefix, re.I)
                    else ""
                ) + guard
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
        if x["id"] not in conversation.get("covered", [])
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
        "model": conversation.get("model"),
        "warnings": warnings,
        "timeline": sorted(rows, key=lambda r: r["timestamp"]),
        "unresolved": list(unresolved.values()),
    }
