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
    name = (dish or "").casefold()
    methods = set(" ".join(stages).lower().split())
    ranked = []
    for r in refs:
        overlap = names.intersection(r.ingredients)
        match = name in [x.casefold() for x in [r.dish, *r.aliases]]
        points = dict(
            dish=50 if match else 0,
            main=24 if r.main in names else 0,
            composition=round(
                6 * len(overlap)
                + 30 * len(overlap) / max(1, len(names | set(r.ingredients)))
            ),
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


def project(state, refs, settings, profile, unknown):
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
    from .spoken import declared,known_scales,variables
    directions=declared(state,profile)
    for direction in directions:
        edit=settings.get("edits",{}).get(direction["id"])
        if edit:direction.update(edit,status="CONFIRMED")
    names.update(r["ingredient"] for r in directions)
    ranked = rank(
        refs,
        ctx["dish"],
        names,
        ctx["stages"],
        settings.get("region", ""),
        settings.get("servings"),
    )
    dish = choose(ranked, names, ctx["dish"])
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
    known_scales(directions,confirmed,units,profile)
    refs_for_dish = [x[1] for x in group]
    recommendations, issues = compare(
        refs_for_dish,
        confirmed,
        units,
        settings.get("variant", "standard"),
        settings.get("method", ""),
        settings.get("adjustments"),
    )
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
        p["id"] for p in pending if re.search(r"thod[ai]|little|थोड़", p["phrase"], re.I)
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
            not DEMO_PRIOR or re.search(r"thod[ai]|little|थोड़", p["phrase"], re.I)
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
    return dict(
        dish=dish,
        variables=variables(state,directions,estimates,ledger),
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
