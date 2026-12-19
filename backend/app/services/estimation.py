"""Deterministic reference retrieval and non-mutating quantity projections."""

import re
from decimal import Decimal as D
from statistics import median

from .averages import compare
from .measures import canonical, normalize, physical

DEMO_PRIOR = False


def display(x):
    return (
        format(round(D(x), 6), "f").rstrip("0").rstrip(".")
        if D(x) != int(x)
        else str(int(x))
    )


def band(a, b):
    return [display(a), display(b)]


def weighted(rows):
    """Rows are (ratio, weight, ID). Robust bounds precede weighted statistics."""
    rows = sorted(rows)
    if len(rows) >= 3:
        center = median([x for x, _, _ in rows])
        mad = median([abs(x - center) for x, _, _ in rows])
        rows = [r for r in rows if abs(r[0] - center) <= max(4 * mad, center / D(2))]
    total = sum(w for _, w, _ in rows)
    mean = sum(x * w for x, w, _ in rows) / total
    running = D(0)
    for x, w, _ in rows:
        running += w
        if running * 2 >= total:
            mid = x
            break
    return mid, mean, rows[0][0], rows[-1][0], [r[2] for r in rows]


def rank(refs, dish, names, stages, region="", servings=None):
    def normalize_title(value):
        value = re.sub(r"[-–—&]+", " ", value.casefold())
        return re.sub(r"^(?:(?:a|an|the|homemade|home made) )+", "", " ".join(value.split()))

    name = normalize_title(dish or "")
    # A translated gloss in a generated title should not hide an exact catalog alias.
    titles = {name, re.sub(r"\s*\([^()]*\)\s*$", "", name).strip()}
    methods = set(" ".join(stages).lower().split())
    ranked = []
    # Shared staples are weaker dish evidence than distinctive ingredients.
    dishes = {n: {r.dish for r in refs if n in r.ingredients} for n in names}
    for r in refs:
        overlap = names.intersection(r.ingredients)
        match = bool(titles.intersection(normalize_title(x) for x in [r.dish, *r.aliases]))
        points = dict(
            dish=50 if match else 0,
            main=24 if r.main in names else 0,
            composition=round(
                6 * len(overlap)
                + 30 * len(overlap) / max(1, len(names | set(r.ingredients)))
            ),
            distinctive=round(sum(18 / len(dishes[n]) for n in overlap)),
            method=6 if methods.intersection(r.method.split()) else 0,
            region=5 if region and region.casefold() == r.region.casefold() else 0,
            servings=4 if servings and servings == r.servings else 0,
        )
        if match or overlap:
            ranked.append((sum(points.values()), r, points))
    return sorted(ranked, key=lambda x: (-x[0], -x[1].quality, x[1].id))


def choose(ranked, names, dish):
    if not ranked:
        return None
    best, r, points = ranked[0]
    explicit = next((ref.dish for _, ref, p in ranked if p["dish"]), None)
    if explicit:
        return explicit
    if dish and dish.casefold() not in ("halwa", "हलवा"):
        return None
    runner = next((score for score, ref, _ in ranked if ref.dish != r.dish), 0)
    if (
        len(names) >= 2
        and names <= {r.main, "water", "salt"}
        and set(r.ingredients) - names - {"water", "salt", r.main + " packets"}
    ):
        return None
    if not points["main"] or best - runner < 7:
        return None
    # A single ingredient must distinguish the anchor from other dishes.
    if len(names) < 2 and any(ref.dish != r.dish and p["main"] for _, ref, p in ranked):
        return None
    return r.dish


def targets(group, scale, units):
    if not group or not scale:
        return {}
    main = group[0][1].main
    refs = [x[1] for x in group]
    return compare(refs, {main: D(scale[0])}, {**units, main: scale[2]}, variant=None)[
        0
    ]


def project(state, refs, settings, profile, unknown, published=None):
    conversation = state.get("conversation", {})
    covered = conversation.get("covered", [])
    if covered:
        context = state["context"]
        state = {
            **state,
            "context": {
                **context,
                "pending": [p for p in context["pending"] if p["id"] not in covered],
            },
        }
    ctx = state["context"]
    pending = [p for p in ctx["pending"] if p["action"] == "add" and not p["quantity"]]
    explicit = [p for p in ctx["pending"] if p["action"] == "add" and p["quantity"]]
    ledger = {}
    units = {}
    incompatible = set()

    def row(name):
        return ledger.setdefault(
            name,
            dict(
                confirmed=D(0),
                estimated=D(0),
                unknown=[],
                planned=[],
                provisional=[D(0), D(0)],
            ),
        )

    for lot in state["lots"]:
        name = canonical(lot["ingredient"])
        data = row(name)
        # Preserve accepted count measurements as counts.
        if lot["unit"] == "piece":
            q = D(lot["quantity"])
            unit = "piece"
        else:
            q, _, unit, conversion = normalize(name, lot["quantity"], lot["unit"])
            if "King Arthur" in conversion:
                data["conversion"] = conversion
        if units.setdefault(name, unit) != unit:
            incompatible.add(name)
            continue
        data[
            "estimated"
            if lot["estimated"] or unit == "g" and lot["unit"] not in ("kg", "g")
            else "confirmed"
        ] += q
    for p in ctx["plans"]:
        row(canonical(p["ingredient"]))["planned"].append(p)
    for p in pending + unknown:
        if p["ingredient"]:
            row(canonical(p["ingredient"]))["unknown"].append(p["id"])
    names = {
        canonical(p["ingredient"])
        for p in [*state["lots"], *pending, *unknown, *explicit]
        if p["ingredient"]
    }
    from .spoken import declared, known_scales, variables

    directions = declared(state, profile)
    recovered = conversation.get("rows", [])
    replaced = {x["id"] for x in recovered} | {
        s["parent"] for s in conversation.get("steps", [])
    }
    directions = [x for x in directions if x["id"] not in replaced] + recovered
    for direction in directions:
        edit = settings.get("edits", {}).get(direction["id"])
        if edit:
            direction.update(edit, status="CONFIRMED", upper=None)
    # Optional and conditional amounts are separate from consumed ingredients.
    extras = [d for d in directions if d.get("role") in ("optional","conditional")]
    directions = [d for d in directions if d not in extras]
    # A package count and its stated weight describe the same batch.
    packet_counts = {}
    for d in directions:
        if d.get("unit") == "packet" and d.get("quantity"):
            packet_counts[d["ingredient"]] = D(d["quantity"])
    weighted = {d["ingredient"] for d in directions if d.get("unit") in {"kg", "g"}}
    weighted.update(units)
    # Reusing drained noodles or stating the package weight is not another addition.
    directions = [
        d
        for d in directions
        if not (
            d["ingredient"] in packet_counts
            and not d.get("quantity")
            and not re.search(r"more|another|और|aur ", d["phrase"], re.IGNORECASE)
        )
    ]
    directions = [
        d
        for d in directions
        if d.get("unit") != "packet" or d["ingredient"] not in weighted
    ]
    names.update(r["ingredient"] for r in directions)
    title = ctx["dish"]
    announced = conversation.get("announcements", [])
    if title and conversation.get("dish") and announced:
        # The streaming parser can retain introductory articles and adjectives.
        # Prefer the complete title when it only removes a spoken lead-in.
        normalized = re.sub(r"^(?:a |an |the |homemade )+", "", title.casefold())
        if normalized == conversation["dish"].casefold():
            title = conversation["dish"]
    matches = [
        (len(alias), ref.dish)
        for ref in refs
        for alias in [ref.dish, *ref.aliases]
        if any(
            re.search(r"(?<!\S)" + re.escape(alias.casefold()) + r"(?!\S)", line)
            for line in announced
        )
        and (ref.method_group != "pressure" or conversation.get("pressure"))
    ]
    description = (title or conversation.get("dish") or "").casefold()
    refs = [
        r
        for r in refs
        if not any(word.casefold() in description for word in r.conflicts)
    ]
    techniques = {
        r.dish
        for r in refs
        if r.requires
        and set(r.requires) <= names
        and r.validation == "validated"
        and r.provenance == "published"
    }
    # A package name alone is not a technique. Prefer an evidenced variant
    # when an announcement contains only a generic product alias.
    if len(techniques) == 1 and matches and not title:
        technique = next(iter(techniques))
        if any(
            ref.dish == technique and ref.main.startswith(max(matches)[1].casefold())
            for ref in refs
        ):
            matches = []
    if (
        len(techniques) == 1
        and not matches
        and not title
        and not conversation.get("dish")
    ):
        title = next(iter(techniques))
    elif matches and not title:
        title = max(matches)[1]
    elif conversation.get("dish") and (
        not title or title.casefold() in {"halwa", "हलवा"}
    ):
        title = conversation["dish"]
    refs = [
        r
        for r in refs
        if r.method_group != "pressure"
        or conversation.get("pressure")
        or title == r.dish
    ]
    ranked = rank(
        [
            ref
            for ref in refs
            if not ref.stage_for
            and (not ref.requires or set(ref.requires) <= names or title == ref.dish)
        ],
        title,
        names,
        ctx["stages"],
        settings.get("region", ""),
        settings.get("servings"),
    )
    dish = choose(ranked, names, title) or (
        title if conversation.get("dish") or announced else None
    )
    group = [x for x in ranked if x[1].dish == dish]
    included_ids = {x[1].id for x in group}
    group.extend(
        (0, r, {}) for r in refs if r.dish == dish and r.id not in included_ids
    )
    main = group[0][1].main if group else None
    estimates = {}
    direct = {}
    for p in pending:
        name = canonical(p["ingredient"]) if p["ingredient"] else ""
        value = physical(p, profile) if name else None
        if (
            value
            and value[1] <= 99999999
            and units.setdefault(name, value[2]) == value[2]
        ):
            direct[p["id"]] = value
            data = row(name)
            for i in (0, 1):
                data["provisional"][i] += value[i]
    confirmed = {
        k: v["confirmed"]
        for k, v in ledger.items()
        if v["confirmed"] > 0 and k not in incompatible
    }
    from .batch import spoken_scales, summarize

    fixed = [d for d in directions if not d.get("upper")]
    spoken_scales([*fixed, *explicit], confirmed, units)
    known_scales(fixed, confirmed, units, profile)
    for name, count in packet_counts.items():
        confirmed[name + " packets"] = count
        units[name + " packets"] = "piece"
    refs_for_dish = [x[1] for x in group]
    # Package count and mass are alternative bases, never two independent votes.
    for index, ref in enumerate(refs_for_dish):
        packets = ref.main + " packets"
        if packets not in ref.ingredients:
            continue
        use_packets = ref.main not in confirmed and packets in confirmed
        omit = ref.main if use_packets else packets
        refs_for_dish[index] = ref.model_copy(
            update={
                "main": packets if use_packets else ref.main,
                "ingredients": {k: v for k, v in ref.ingredients.items() if k != omit},
            }
        )
    portions = None
    if (
        conversation.get("model")
        and refs_for_dish
        and not confirmed
        and not any(d.get("quantity") for d in directions + explicit)
    ):
        from .final import spoken_overview

        portions = (
            spoken_overview(conversation.get("lines", [])).get("servings")
            or settings.get("servings")
            or 1
        )
    # A stated yield can scale a recipe even when the only spoken
    # measurement is a seasoning. Never use it to override a known anchor.
    if refs_for_dish and not portions and not any(
        canonical(n) in confirmed for ref in refs_for_dish for n in [ref.main, *ref.secondary]
    ):
        from .final import spoken_overview

        portions = settings.get("servings") or spoken_overview(
            conversation.get("lines", [])
        ).get("servings")
    recommendations, issues = compare(
        refs_for_dish,
        confirmed,
        units,
        settings.get("variant", "standard"),
        settings.get("method", ""),
        settings.get("adjustments"),
        portions=portions,
    )
    # Only explicitly compatible sub-recipes may supply a missing measure.
    # Keep different stages separate and prefer direct evidence for the dish.
    stages = {}
    for ref in refs:
        if dish in ref.stage_for and ref.main in confirmed:
            stages.setdefault(ref.dish, []).append(ref)
    for stage in stages.values():
        scaled, _ = compare(
            stage, confirmed, units, settings.get("variant", "standard")
        )
        for name, target in scaled.items():
            recommendations.setdefault(name, target)
    for ref in refs_for_dish:
        for name, target in recommendations.items():
            if ref.id in target["reference_ids"] and name in ref.display_units:
                target["display_unit"] = ref.display_units[name]
            if ref.cooking_liquid == name and (
                ref.id in target["reference_ids"] or target["dish"] != dish
            ):
                target["technique"] = ref.method_group
                target["liquid_note"] = ref.liquid_note
    for n in recommendations:
        row(n)
    if DEMO_PRIOR and main in confirmed and main in ledger:
        for item in recommendations.values():
            item["scale"] = band(
                *(confirmed[main] + x for x in ledger[main]["provisional"])
            )
    for name, data in ledger.items():
        recorded = data["confirmed"] + data["estimated"]
        lo, hi = data["provisional"]
        target = recommendations.get(name)
        data.update(
            unit=units.get(name) or (target or {}).get("unit"),
            recorded=display(recorded),
            confirmed=display(data["confirmed"]),
            estimated=display(data["estimated"]),
            provisional=band(lo, hi),
            total=band(recorded + lo, recorded + hi),
            reference=target,
        )
        if target:
            target["remaining"] = display(max(D(0), D(target["mean"]) - recorded))
            if target["personal"]:
                target["personal_remaining"] = display(
                    max(D(0), D(target["personal"]) - recorded)
                )
            a, b = map(D, target["target"])
            data["remaining"] = band(
                max(0, a - recorded - hi), max(0, b - recorded - lo)
            )
        if name in incompatible:
            data["incompatible"] = True
            data["reference"] = None
    small = {
        p["id"]
        for p in pending
        if re.search(r"thod[ai]|little|थोड़", p["phrase"], re.IGNORECASE)
    }
    for p in pending:
        name = canonical(p["ingredient"]) if p["ingredient"] else ""
        data = ledger.get(name, {})
        target = data.get("reference") or {}
        estimate = dict(
            id=p["id"],
            phrase=p["phrase"],
            ingredient=name,
            evidence=p["evidence"],
            session_version=ctx["version"],
            dish=dish,
            scaling=main,
            reference_ids=[],
            matches=0,
            calibration=None,
            confidence="insufficient",
            review=True,
            source="Unable to estimate reliably",
            method="No compatible measurement",
            context=dict(
                stages=ctx["stages"][-2:],
                recorded=data.get("recorded"),
                scale=target.get("scale"),
            ),
        )
        if p["id"] in direct and name not in incompatible:
            a, b, unit, source = direct[p["id"]]
            personal = source.startswith("Personal")
            if personal:
                size = next(m for m in profile if source.endswith(m["id"]))
                source = f"Personal calibration · {settings.get('profile')} · {size['quantity']} {size['unit']} per {size['measure']} · {source}"
            estimate.update(
                range=band(a, b),
                unit=unit,
                quantity=display((a + b) / 2),
                source=source,
                method="Count × calibrated size" if personal else "Portion conversion",
                confidence="moderate" if personal else "low",
                calibration=source.split()[-1] if personal else None,
            )
        elif target and (
            not DEMO_PRIOR
            or re.search(r"thod[ai]|little|थोड़", p["phrase"], re.IGNORECASE)
        ):
            unallocated = [key for key in data["unknown"] if key not in direct]
            a, b = map(D, data["remaining"])
            estimate.update(
                reference_ids=target["reference_ids"],
                matches=target["matches"],
                unit=target["unit"],
            )
            if not DEMO_PRIOR:
                estimate.update(
                    reference_mean=target["mean"],
                    reference_remaining=target["remaining"],
                    method="Reference totals cannot quantify an unspecified addition. Please measure or keep unknown.",
                )
                data["shared_gap"] = data["remaining"]
            elif b > 0 and not any(x["ingredient"] == name for x in explicit):
                # Demonstration prior. No event distribution when occurrences overlap.
                low, high = a * D(".05"), b * D(".15")
                estimate.update(
                    source="Reference ratios · demo prior",
                    confidence="low",
                    method="5–15% of positive reference gap; illustrative only",
                )
                if len(unallocated) == 1 and low > 0 and high >= D(".01"):
                    estimate.update(
                        range=band(low, high), quantity=display((low + high) / 2)
                    )
                    base = D(data["recorded"])
                    data["total"] = band(
                        base + D(data["provisional"][0]) + low,
                        base + D(data["provisional"][1]) + high,
                    )
                else:
                    estimate.update(
                        source="Unable to estimate reliably",
                        method="Shared reference gap only. No event allocation.",
                        confidence="insufficient",
                    )
                    data["shared_gap"] = data["remaining"]
                    if len(unallocated) > 1 and set(unallocated) <= small:
                        n = len(unallocated)
                        # One pooled envelope; do not assign shares to individual events.
                        pooled = (a * (1 - D(".95") ** n), b * (1 - D(".85") ** n))
                        data["pooled"] = band(*pooled)
                        data["total"] = band(
                            *(
                                D(data["recorded"])
                                + D(data["provisional"][i])
                                + pooled[i]
                                for i in (0, 1)
                            )
                        )
                        estimate.update(
                            method="Combined small-addition range only. No individual allocation.",
                            pooled=data["pooled"],
                        )
        estimates[p["id"]] = estimate
    batch = summarize(state, directions, ledger, unknown, estimates)
    from .batch import finish_batch

    if state.get("complete"):
        from .comparisons import suggest
        suggest(batch["items"], dish or title, published)
    finish_batch(batch, conversation, portions)
    from .quantities import decorate
    decorate(batch, extras, conversation)
    resolved = {
        pid: item
        for item in batch["items"]
        if item["estimated"] and item["note"].startswith(("Suggested ratio", "Suggested small amount", "Scaled from"))
        for pid in item["ids"]
    }
    details = variables(state, directions, estimates, ledger)
    for detail in details:
        item = resolved.get(detail["id"])
        if item and not detail["quantity"]:
            detail.update(
                quantity=item["quantity"],
                unit=item["unit"],
                status="INFERRED",
                explanation=item["note"],
                evidence=[item.get("comparison") or ("model estimate" if item["note"].startswith("Suggested small") else "conversation ratio")],
            )
    batch["covered"].extend(covered)
    return dict(
        dish=dish,
        batch=batch,
        variables=details,
        issues=issues,
        main=main,
        ledger=ledger,
        estimates=estimates,
        unknown=unknown,
        ranked=[
            dict(
                id=r.id,
                dish=r.dish,
                score=score,
                reasons=points,
                quality=str(r.quality),
                provenance=r.provenance,
                source=r.source,
                url=str(r.url) if r.url else None,
            )
            for score, r, points in ranked
        ],
        settings=settings,
        profile=profile,
    )
