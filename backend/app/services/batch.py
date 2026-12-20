"""A recipe-level view. Never allocate a reference total to individual events."""

import re
from decimal import ROUND_HALF_UP
from decimal import Decimal as D

from .averages import fmt
from .measures import canonical, normalize


def practical(value, unit):
    n = D(value)
    step = D(1) if n >= 10 else D("0.1") if n >= 1 else D("0.01")
    return fmt(n.quantize(step, rounding=ROUND_HALF_UP) or n)


def metric(q, unit):
    if unit in {"kg", "litre", "l"}:
        return D(q) * 1000, "g" if unit == "kg" else "ml"
    return D(q), unit


def spoken_scales(rows, confirmed, units):
    # A clear recipe direction can establish a provisional batch size, even
    # though it is not proof that the cook actually added that amount.
    totals = {}
    for p in rows:
        if (
            not p.get("ingredient")
            or not p.get("quantity")
            or p.get("unit") not in {"kg", "g", "litre", "l", "ml", "piece", "cup", "tbsp", "tsp"}
        ):
            continue
        if re.search(
            r"maybe|perhaps|roughly|about|लगभग|शायद|[?]", p["phrase"], re.IGNORECASE
        ):
            continue
        name = canonical(p["ingredient"])
        q, u = metric(p["quantity"], p["unit"])
        if u in {"cup", "tbsp", "tsp"}:
            converted = normalize(name, q, u)
            if not converted or converted[0] != converted[1]:
                continue
            q, _, u, *_ = converted
        totals.setdefault(name, {}).setdefault(u, D(0))
        totals[name][u] += q
    for name, amounts in totals.items():
        if len(amounts) != 1:
            continue
        unit, value = next(iter(amounts.items()))
        if name not in units:
            units[name], confirmed[name] = unit, value
        elif name in confirmed and units[name] == unit:
            confirmed[name] += value


def summarize(state, directions, ledger, unknown, estimates):
    groups = {}
    for item in state["ingredients"]:
        name = canonical(item["ingredient"])
        groups.setdefault(name, []).append(dict(item, recorded=True))
    for item in [*directions, *state["context"]["pending"], *unknown]:
        if item.get("action", "add") != "add" or not item.get("ingredient"):
            continue
        name = canonical(item["ingredient"])
        entry = dict(item, estimated=item.get("status") != "CONFIRMED")
        guess = estimates.get(item["id"], {})
        if (
            not entry.get("quantity")
            and guess.get("quantity")
            and guess.get("calibration")
        ):
            entry.update(quantity=guess["quantity"], unit=guess["unit"], estimated=True)
        groups.setdefault(name, []).append(entry)
    result = []
    reviewable = []
    for name, items in groups.items():
        ref = ledger.get(name, {}).get("reference")
        amounts = {}
        vague = []
        for i in items:
            if not i.get("quantity"):
                vague.append(i)
                continue
            q, unit = metric(i["quantity"], i["unit"])
            amounts[unit] = amounts.get(unit, D(0)) + q
        if not amounts:
            amounts[ref["unit"] if ref else None] = D(0)
        for unit, total in amounts.items():
            relevant = [
                i
                for i in items
                if i.get("quantity") and metric(i["quantity"], i["unit"])[1] == unit
            ]
            spoken_total = sum(
                (
                    metric(i["quantity"], i["unit"])[0]
                    for i in relevant
                    if not i["estimated"]
                ),
                D(0),
            )
            spread = sum(
                (
                    metric(i["upper"], i["unit"])[0]
                    - metric(i["quantity"], i["unit"])[0]
                    for i in relevant
                    if i.get("upper")
                ),
                D(0),
            )
            suggested = any(i["estimated"] for i in relevant)
            value = fmt(total) if total else None
            note = ""
            compatible = ref and ref["unit"] == unit and len(amounts) == 1
            if unit == "glass":
                if ref and ref["unit"] == "ml":
                    note = f"Suggested volume for this batch: {practical(ref['mean'], 'ml')} ml. Glass sizes vary."
                unit = "glass" if total == 1 else "glasses"
            if compatible and not spread:
                target = practical(ref["mean"], unit)
                low, high = map(D, ref["target"])
                if vague and D(target) > total:
                    if total:
                        note = f"{fmt(total)} {unit} specified. Suggestion includes the extra."
                    value, suggested = target, True
                elif vague:
                    note = f"Extra amount unclear. Similar recipes suggest {target} {unit} in total."
                elif total > high * D("1.5") or total < low / 2:
                    note = (
                        f"Check this amount. Similar recipes suggest {target} {unit}."
                    )
                reviewable.extend(i["id"] for i in vague)
            elif vague and total:
                note = "Extra amount unclear."
            if compatible and suggested and not total:
                if unit == "piece" and ref.get("display_unit") == "sachet":
                    unit = "sachet" if value == "1" else "sachets"
                elif unit == "piece" and D(value) < 1:
                    value = fmt(
                        (D(value) * 4).quantize(D(1), rounding=ROUND_HALF_UP) / 4
                        or D(value)
                    )
                elif unit == "ml" and ref.get("display_unit") == "tbsp":
                    value = fmt(
                        (D(value) / 15).quantize(D(1), rounding=ROUND_HALF_UP)
                        or D(value) / 15
                    )
                    unit = "tbsp"
                elif ref.get("liquid_note"):
                    note = ref["liquid_note"]
            if unit == "packet" and total != 1:
                unit = "packets"
            if total and not vague and len(amounts) > 1:
                note = "Check the units before combining amounts."
            result.append(
                {
                    "ingredient": name,
                    "quantity": value,
                    **({"upper": fmt(total + spread)} if spread else {}),
                    "unit": unit,
                    "estimated": suggested,
                    "spoken_quantity": fmt(spoken_total) if spoken_total else None,
                    "note": note,
                    "phrase": " ".join(i.get("phrase", "") for i in vague),
                    "ids": [i["id"] for i in relevant + vague if i.get("id")],
                    "recorded": [
                        i["ingredient"] for i in relevant if i.get("recorded")
                    ],
                }
            )
    if any(v.get("reference") for v in ledger.values()):
        for p in state["context"]["pending"]:
            if (
                p["action"] == "add"
                and p.get("ingredient")
                and p.get("quantity")
                and p["unit"] in {"kg", "g", "ml", "litre", "piece"}
                and not re.search(
                    r"maybe|perhaps|roughly|about|लगभग|शायद|[?]",
                    p["phrase"],
                    re.IGNORECASE,
                )
                and (
                    canonical(p["ingredient"]) in ledger
                    or any(
                        canonical(p["ingredient"]) == v["reference"]["scaling"]
                        for v in ledger.values()
                        if v.get("reference")
                    )
                )
            ):
                reviewable.append(p["id"])
    mentioned = set(groups) | {
        canonical(x) for x in state["context"].get("mentioned", [])
    }
    mentioned.update(canonical(x["ingredient"]) for x in state["context"]["plans"])
    for event in state.get("history", []):
        name = event.get("ingredient") if isinstance(event, dict) else event.ingredient
        if name:
            mentioned.add(canonical(name))
    evidence = [v["reference"] for v in ledger.values() if v.get("reference")]
    sources = {rid for r in evidence for rid in r["reference_ids"]}
    missing = [
        {
            "ingredient": n,
            "quantity": practical(v["reference"]["mean"], v["reference"]["unit"]),
            "unit": v["reference"]["unit"],
        }
        for n, v in ledger.items()
        if n not in mentioned
        and v.get("reference")
        and v["reference"]["matches"] >= 2
        and v["reference"]["matches"] * 2 > len(sources)
    ]
    for name, data in ledger.items():
        ref = data.get("reference")
        if name in mentioned or not ref or not ref.get("liquid_note"):
            continue
        missing = [item for item in missing if item["ingredient"] != name]
        result.append(
            dict(
                ingredient=name,
                quantity=practical(ref["mean"], ref["unit"]),
                unit=ref["unit"],
                estimated=True,
                ids=[],
                recorded=[],
                phrase="",
                note=ref["liquid_note"],
            )
        )
    return {"items": result, "optional": missing, "covered": reviewable}


ADJUST = re.compile(
    r"to taste|स्वाद|sw[a]+d|svaad|સ્વાદ|as (?:needed|required)|if needed|optional|"
    r"ज़रूरत|जरूरत|आवश्यक|zar(?:u|oo)rat|as necessary", re.I
)
SMALL = re.compile(
    r"\b(?:a little|a bit|tiny bit|a splash|a dash|thod[ai]|thor[ai]|itn[ai]|zara sa)\b|"
    r"थो[डड़]़?[ाी]|इतना|ज़?रा सा|થોડ", re.I
)


def finish_batch(batch, conversation, portions):
    """Apply technique ratios only to unresolved rows with one explicit, compatible anchor."""
    items = batch["items"]
    groups = {}
    for item in items:
        groups.setdefault(item["ingredient"], []).append(item)
        if portions and item["estimated"] and item["quantity"]:
            item["note"] = (
                f"Reference batch for {portions} {'serving' if portions == 1 else 'servings'}. Check the serving size. "
                + item["note"]
            )
    candidates = {}
    # Directly spoken relative quantities take precedence over model ratios.
    explicit = {}
    for target, rows in groups.items():
        for row in rows:
            for anchor in groups:
                if anchor == target:
                    continue
                sentence = row.get("phrase", "").casefold()
                relative = re.search(
                    r"\b(twice|half|double|three times) (?:as much )?"
                    + re.escape(target)
                    + r" (?:as|to) (?:the )?"
                    + re.escape(anchor)
                    + r"\b",
                    sentence,
                )
                if relative:
                    factor = {"twice": 2, "double": 2, "half": 0.5, "three times": 3}[
                        relative[1]
                    ]
                    explicit[target] = (
                        f"{target}|{anchor}|{factor}|Spoken proportion relative to {anchor}"
                    )
    rules = [
        rule
        for rule in conversation.get("ratios", [])
        if canonical(rule.split("|")[0]) not in explicit
    ]
    for rule in [*explicit.values(), *rules]:
        fields = rule.split("|", 3)
        if len(fields) != 4:
            continue
        target, anchor, factor, reason = (x.strip() for x in fields)
        target, anchor = canonical(target), canonical(anchor)
        if (
            len(groups.get(target, [])) != 1
            or len(groups.get(anchor, [])) != 1
            or not re.fullmatch(r"[0-9]{1,3}(?:[.][0-9]{1,6})?", factor)
            or not 0 < D(factor) <= 100
            or not 8 <= len(reason) <= 220
        ):
            continue
        base, row = groups[anchor][0], groups[target][0]
        if (
            row["quantity"]
            or base.get("upper")
            or not base["spoken_quantity"]
            or base["estimated"]
            or base["unit"] not in {"g", "ml", "cup", "tbsp", "tsp", "bowl"}
            or row.get("spoken_quantity")
            or row.get("role") in {"optional", "conditional"}
            or ADJUST.search(row.get("phrase") or "")
            or (target not in explicit and SMALL.search(row.get("phrase") or ""))
        ):
            continue
        value = D(base["spoken_quantity"]) * D(factor)
        if D("0.01") <= value <= 100000:
            candidates.setdefault(target, set()).add((value, base["unit"], reason))
    for target, choices in candidates.items():
        if len(choices) == 1:
            value, unit, reason = choices.pop()
            groups[target][0].update(
                quantity=practical(value, unit),
                unit=unit,
                estimated=True,
                note="Suggested ratio · " + reason,
            )
    # Only fill a single unresolved, explicitly vague addition after stronger evidence.
    small = {}
    limits = {"g": 20, "ml": 30, "tsp": 3}
    for proposal in conversation.get("small_amounts", []):
        if not isinstance(proposal, str):
            continue
        fields = proposal.split("|")
        if len(fields) != 3:
            continue
        name, amount, unit = (part.strip() for part in fields)
        if unit not in limits or not re.fullmatch(r"\d{1,2}(?:\.\d{1,3})?", amount):
            continue
        if D("0.01") <= D(amount) <= limits[unit]:
            small.setdefault(canonical(name), set()).add((D(amount), unit))
    for name, choices in small.items():
        if len(choices) != 1 or len(groups.get(name, [])) != 1:
            continue
        row = groups[name][0]
        phrase = row.get("phrase") or ""
        if (row.get("quantity") or row.get("spoken_quantity") or row.get("upper")
                or row.get("role") in {"optional", "conditional"}
                or ADJUST.search(phrase) or not SMALL.search(phrase)):
            continue
        value, unit = choices.pop()
        row.update(quantity=practical(value, unit), unit=unit, estimated=True,
                   note="Suggested small amount · confirm for this batch")
    for item in items:
        if not item["quantity"] and ADJUST.search(item.get("phrase") or ""):
            item["note"] = ("Adjust to taste, starting with a small amount."
                            if re.search(r"taste|स्वाद|sw[a]+d|svaad|સ્વાદ", item["phrase"], re.I)
                            else "Add gradually only as needed.")
        item["status"] = (
            "NEEDS_CONFIRMATION"
            if not item["quantity"]
            else "INFERRED"
            if item["estimated"]
            else "CONFIRMED"
        )
