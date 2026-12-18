"""Build method and evidence indexes from the same replay as ingredient totals."""

import json
from datetime import UTC, datetime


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

    from .language import clean, foods
    import re

    def preserve(text, source):
        # A single measured lot can be just one part of a spoken instruction.
        if (
            re.search(
                r"\b(?:mix|combine|stir|cover|boil|rest|fry|simmer|until|flame|heat|minutes?|then)\b|मिला|उबाल|ढक|भून|मिनट|आंच",
                source,
                re.I,
            )
            or len(foods(clean(source))) > 1
        ):
            return source
        return text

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
            text = preserve(text, e.transcript)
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
            elif re.search(r"more|थोड़[ीा] और|thod[ai] aur", text, re.IGNORECASE):
                text = f"Add a little more {name}."
            elif re.search(r"to taste|स्वाद|swad|swaad", text, re.IGNORECASE):
                text = f"Add {name} to taste."
            else:
                text = f"Add the {name}."
            text = preserve(text, step["text"])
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
    method = [
        row
        for i, row in enumerate(method)
        if not i
        or (row["timestamp"], row["text"])
        != (method[i - 1]["timestamp"], method[i - 1]["text"])
    ]
    if conversation.get("model_steps") or conversation.get("unclear"):
        speech_ids = set(conversation["speech_ids"])
        model_steps = conversation["model_steps"]
        covered = {step["segment"] for step in model_steps} | set(
            conversation.get("unclear", [])
        )
        represented = {step["id"]: step["segment"] for step in steps}

        def replaced(item):
            ids = set(links.get(item["id"], {}).get("segments", []))
            if item["id"] in represented:
                ids.add(represented[item["id"]])
            return bool(ids & speech_ids & covered)

        method = [item for item in method if not replaced(item)]
        method.extend(
            dict(
                step,
                kind="suggested" if step.get("suggested") else "spoken",
                timestamp=spoken[step["segment"]],
            )
            for step in model_steps
        )
        method.sort(key=lambda item: item["timestamp"])
    # A package description can be transcribed separately from its mass.
    import re

    for first, second in zip(method, method[1:]):
        a, b = first["text"], second["text"]
        if re.search(r"\bpack(?:et)?s?\b", a, re.IGNORECASE) and re.fullmatch(
            r"Add \d+(?:\.\d+)? (?:g|grams?|kg)(?: of)? [\w ]+[.]?", b, re.IGNORECASE
        ):
            from .language import clean, foods

            if foods(clean(b)) and set(foods(clean(b))) <= set(foods(clean(a))):
                second["package_description"] = True
    method = [step for step in method if not step.get("package_description")]
    questions = list(dict.fromkeys(conversation.get("questions", [])))
    if conversation.get("model"):
        original = list(method)
        words = " ".join(m["text"] for m in original).lower()
        ideas = list(conversation.get("suggestions", []))
        batch = state["estimation"]["batch"]["items"]
        for item in batch:
            liquid = item["ingredient"]
            ref = state["estimation"]["ledger"].get(liquid, {}).get("reference") or {}
            main = state["estimation"].get("main")
            if (
                main
                and ref.get("technique") == "boil"
                and liquid not in words
                and not re.search(r"boil|drain|rinse|बॉयल|उबाल", words)
            ):
                before = next(
                    (
                        n
                        for n, m in enumerate(original, 1)
                        if main.split()[0] in m["text"].lower()
                    ),
                    len(original) + 1,
                )
                ideas.append(
                    f"{before}|Bring the {liquid} to a boil before adding the {main}."
                )
                if "cook" not in words:
                    ideas.append(
                        f"{len(original) + 1}|Cook the {main} according to the package directions."
                    )
        for idea in ideas:
            position, _, text = idea.partition("|")
            text = text.strip()
            position = position.strip().removeprefix("before ")
            if any(
                n not in {i["ingredient"] for i in batch}
                and not any(n in foods(i["ingredient"]) for i in batch)
                for n in foods(clean(text))
            ):
                continue
            if (
                not position.isdecimal()
                or len(position) > 3
                or not 1 <= int(position) <= len(original) + 1
                or not 3 <= len(text) <= 220
                or re.search(r"\d", text)
                or re.search(
                    r"store|refrigerate|serve|garnish|optional|if desired",
                    text,
                    re.IGNORECASE,
                )
                or any(text.lower() in m["text"].lower() for m in method)
            ):
                continue
            if text.lower().startswith(("bring", "boil")) and any(
                "boil" in m["text"].lower() for m in method
            ):
                continue
            index = int(position) - 1
            if re.match(r"sauté|saute|fry|stir|simmer|cook|mix", text, re.IGNORECASE):
                for ingredient in batch:
                    noun = ingredient["ingredient"].rstrip("s")
                    if noun in text.lower():
                        first = next(
                            (
                                n
                                for n, m in enumerate(original)
                                if noun in m["text"].lower()
                            ),
                            None,
                        )
                        if first is not None:
                            index = max(index, first + 1)
            anchor = original[min(index, len(original) - 1)] if original else None
            if anchor:
                method.insert(
                    method.index(anchor) if index < len(original) else len(method),
                    dict(
                        anchor,
                        id=anchor["id"] + "-suggestion-" + str(len(method)),
                        kind="suggested",
                        text="AI suggestion · " + text,
                    ),
                )
        if re.search(r"cook|fry|pan|boil|heat|roast|simmer|bake|पका|भून", words) or any(
            i.get("reference") and i["reference"].get("liquid_note")
            for i in state["estimation"]["ledger"].values()
        ):
            if not re.search(r"low|medium|high|degrees|°|आंच|आँच", words) and not any(
                "heat" in q.lower() for q in questions
            ):
                questions.append("What heat setting did you use?")
            if not re.search(
                r"minute|second|hour|until|whistle|मिनट|जब तक", words
            ) and not any("long" in q.lower() for q in questions):
                questions.append(
                    "How long did it cook, or how did you know it was ready?"
                )
    if conversation.get("pressure"):
        import re

        for item in method:
            if re.search(
                r"open .*lid|open .*cooker|ढक्कन.*खोल|lid.*open|remove .*lid",
                item["text"],
                re.IGNORECASE,
            ):
                prefix = re.split(
                    r"open |remove (?:the )?lid|ढक्कन", item["text"], flags=re.IGNORECASE
                )[0].strip()
                guard = "Open the lid only after the cooker has fully depressurized, following its instructions."
                item["text"] = (
                    prefix + " "
                    if re.search(
                        r"whistle|सीटी|heat|minute|मिनट", prefix, re.IGNORECASE
                    )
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
    # Keep explicit overview evidence separate from the model's paraphrases.
    overview = spoken_overview(
        [row["text"] for row in rows if row["kind"] in {"speech", "typed"}]
    )
    return {
        "overview": overview,
        "questions": questions,
        "method": method,
        "model": conversation.get("model"),
        "warnings": warnings,
        "timeline": sorted(rows, key=lambda r: r["timestamp"]),
        "unresolved": list(unresolved.values()),
    }


def spoken_overview(lines):
    import re
    from .language import NUM, clean

    info = {}
    prep, tips = [], []
    for line in lines:
        for clause in re.split(r"(?<!\d)[.!?।]|[.!?।](?!\d)", line):
            text = clean(clause)
            normalized = " ".join(
                NUM.get(w, w) if NUM.get(w, "").isdigit() else w for w in text.split()
            )
            size = re.search(
                r"(?:serves?|makes|for) (\d{1,3}) (?:people|portions|servings)|(?:serves|servings) (\d{1,3})(?!\d)|(\d{1,3}) (?:servings|लोगों|लोग|logo|લોકો)",
                normalized,
            )
            if size:
                count = int(next(v for v in size.groups() if v))
                if count:
                    info["servings"] = count
            timing = re.search(
                r"\d+(?:\.\d+)? (?:minutes?|mins?|hours?|seconds?|मिनट|घंटे|घंटा|મિનિટ)",
                normalized,
            )
            if re.search(
                r"\b(?:chop|wash|soak|peel|grate|slice|rinse|dice|marinate)\b|धो |काट|छील|भिगो|कद्दूकस|धुल|સમાર",
                text,
            ):
                prep.append(clause.strip())
            if re.search(
                r"\b(?:tip|secret|trick|always remember)\b|ध्यान रख|टिप|याद रख|ખાસ ધ્યાન",
                text,
            ):
                tips.append(clause.strip())
            if timing and re.search("prep time|preparation time|तैयारी", text):
                info["prep_time"] = timing[0]
            elif timing and re.search(
                "cooking time|total cook|in total|कुल समय|पकाने का समय", text
            ):
                info["duration"] = timing[0]
    if prep:
        info["preparation"] = "\n".join(dict.fromkeys(prep))[:3000]
    if tips:
        info["tips"] = "\n".join(dict.fromkeys(tips))[:3000]
    return info
