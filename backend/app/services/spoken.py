"""Recipe directions are evidence of what to use, never evidence of a completed addition."""

import re
from decimal import Decimal

from .language import NUM, clean, foods
from .measures import MEASURES, normalize


def declared(state, profile):
    active = []
    from types import SimpleNamespace

    for event in state.get("history", []):
        if isinstance(event, dict):
            event = SimpleNamespace(**event)
        if event.action == "undo":
            active.pop()
        else:
            active.append(event)
    rows = []
    for e in active:
        if e.action != "instruction":
            continue
        text = clean(e.transcript)
        names = foods(text)
        if not names or not re.search(
            r"to taste|स्वाद\s*अनुसार|स्वादानुसार|as required|daal|dalna|daalo| le lo| lo$|डाल|add |નાખ|ઉમેર| લો", text
        ):
            continue
        name = names[-1]
        words = text.replace("half a ", "half ").split()
        count = measure = None
        for i, w in enumerate(words):
            unit = next(
                (u for u, aliases in MEASURES.items() if w in aliases.split()), None
            )
            if i and unit:
                q = NUM.get(words[i - 1], words[i - 1])
                if re.fullmatch(r"\d+(?:\.\d+)?", q) and Decimal(q) > 0:
                    count, measure = q, unit
                    break
        from .language import amount

        if not count:
            q, u = amount(text)
            if q:
                count, measure = str(q), u
        rows.append(
            dict(
                id=str(e.id),
                ingredient=name,
                phrase=e.transcript,
                quantity=count,
                unit=measure,
                status="CONFIRMED" if count else "PENDING",
            )
        )
    return rows


def known_scales(rows, confirmed, units, profile):
    for row in rows:
        name = row["ingredient"]
        if (
            not row["quantity"]
            or name in confirmed
            or sum(x["ingredient"] == name for x in rows) > 1
        ):
            continue
        value = normalize(name, row["quantity"], row["unit"], profile)
        if value and value[0] == value[1] and "King Arthur" not in value[3]:
            confirmed[name] = value[0]
            units[name] = value[2]
            row["basis"] = value[3]


def variables(state, rows, estimates, ledger):
    variables = []
    for p in [*rows, *state["context"]["pending"]]:
        name = p["ingredient"]
        target = ledger.get(name, {}).get("reference")
        guess = estimates.get(p["id"], {})
        value = guess.get("quantity")
        status = (
            p.get("status")
            if p.get("status") in {"CONFIRMED", "INFERRED"}
            else "NEEDS_CONFIRMATION"
            if p.get("quantity")
            else "PENDING"
        )
        if value:
            status = "INFERRED"
        if not p.get("quantity") and target and not value:
            status = (
                "INFERRED"
                if (p in rows or p.get("action") == "plan")
                and not re.search(r"more|aur|और", p["phrase"], re.I)
                else "NEEDS_CONFIRMATION"
            )
        confidence = (
            1
            if status == "CONFIRMED"
            else (
                0.65
                if guess.get("calibration")
                else 0.45
                if value
                else min(0.8, 0.3 + target["matches"] * 0.1)
                if target
                else 0
            )
        )
        item = dict(
            id=p["id"],
            ingredient=name,
            original_expression=p["phrase"],
            quantity=p.get("quantity") or value,
            unit=p.get("unit") or guess.get("unit"),
            status=status,
            confidence=confidence,
            scope="direction" if p in rows else "proposal",
            reference_total=target and target["mean"],
            reference_unit=target and target["unit"],
            evidence=target["reference_ids"] if target else [],
            explanation=guess.get("method")
            or p.get("basis")
            or ("Whole-recipe arithmetic mean" if target else "No compatible scale"),
        )
        if (
            (item["scope"] == "direction" or p.get("action") == "plan")
            and status == "INFERRED"
            and target
        ):
            item.update(quantity=target["mean"], unit=target["unit"])
        variables.append(item)
    return variables


def cue_types(text):
    return [
        key
        for key, pattern in {
            "pressure": r"सीटी|सिटी|whistles?|seeti|siti|pressure cooker|कुकर",
            "timing": r"minutes?|seconds?|mins?|hours?|मिनट|મિનિટ",
            "temperature": r"degrees?|°|heat|flame|आंच|आँच|તાપ",
            "colour": r"colo[u]?r|golden|रंग|लाल|રંગ",
            "consistency": r"consistency|thicken|thick|runny|syrupy|reduce|गाढ़|ઘટ્ટ",
            "texture": r"soft|thick|dry|smooth|नरम|मुलायम|गाढ़|નરમ",
            "readiness": r"until|when|jab|reduce|जब|સુધી",
        }.items()
        if re.search(pattern, text, re.I)
    ]
