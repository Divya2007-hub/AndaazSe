"""Equal votes per distinct, compatible source. Never write to the event ledger."""

from decimal import Decimal as D
from statistics import median

from .measures import canonical, normalize


def fmt(n):
    return format(round(D(n), 6), "f").rstrip("0").rstrip(".") or "0"


def compare(
    refs,
    confirmed,
    units,
    variant="standard",
    method="",
    preferences=None,
    *,
    portions=None,
):
    if not refs:
        return {}, {}
    dish = refs[0].dish
    anchors = {
        canonical(n)
        for r in refs
        for n in [r.main, *r.secondary]
        if canonical(n) in confirmed
    }
    candidates = {canonical(n) for r in refs for n in r.ingredients}
    results = {}
    problems = {}
    prepared = []
    for r in refs:
        amounts = {}
        for raw, m in r.ingredients.items():
            n = canonical(raw)
            val = (
                (m.quantity, m.quantity, "piece")
                if m.unit == "piece"
                else normalize(n, m.quantity, m.unit)
            )
            if val and val[0] == val[1]:
                amounts[n] = (
                    val[0],
                    val[2],
                    r.original.get(raw, f"{m.quantity} {m.unit} {raw}"),
                )
        prepared.append((r, amounts))
    for name in sorted(candidates):
        rejected = []
        rows = []
        seen = set()
        links = set()
        dimensions = {}
        for r, amounts in prepared:
            reason = None
            uri = str(r.url).split("#")[0].split("?utm_")[0].rstrip("/")
            signature = tuple(sorted((k, *v[:2]) for k, v in amounts.items()))
            if r.dish != dish:
                reason = "Other dish"
            elif r.validation != "validated" or r.provenance != "published":
                reason = "Unverified evidence"
            elif variant is not None and r.variant != variant:
                reason = "Different variant · " + r.variant
            elif method and r.method_group not in (method, "unspecified"):
                reason = "Different cooking method"
            elif name not in amounts:
                reason = "Missing or uncertain measurement"
            elif uri in links or signature in seen:
                reason = "Duplicate source or measurements"
            else:
                q, u, original = amounts[name]
                ratios = []
                bases = []
                for a in sorted(anchors - {name}):
                    if a not in amounts:
                        continue
                    v, unit, raw = amounts[a]
                    if units[a] != unit:
                        continue
                    ratios.append(confirmed[a] / v)
                    bases.append(f"{a} {confirmed[a]} {unit} ÷ {v} {unit} ({raw})")
                if not ratios and portions and r.servings and not anchors:
                    ratios.append(D(portions) / r.servings)
                    bases.append(
                        f"{portions} serving(s) ÷ {r.servings} reference serving(s)"
                    )
                if not ratios:
                    reason = "No compatible confirmed anchor"
                elif max(ratios) > min(ratios) * D("1.10"):
                    reason = "Conflicting anchor scales · " + ", ".join(bases)
                elif name in units and units[name] != u:
                    reason = "Incompatible unit"
                else:
                    seen.add(signature)
                    links.add(uri)
                    dimensions[u] = dimensions.get(u, 0) + 1
                    rows.append(
                        (
                            q * sum(ratios) / len(ratios),
                            u,
                            dict(
                                id=r.id,
                                source=r.source,
                                url=str(r.url),
                                original=original,
                                normalized=f"{fmt(q)} {u}",
                                bases=bases,
                                quality=str(r.quality),
                                license=r.license,
                                notes=r.notes,
                            ),
                        )
                    )
            if reason:
                rejected.append(
                    dict(id=r.id, source=r.source, url=str(r.url), reason=reason)
                )
        if not rows:
            problems[name] = rejected
            continue
        unit = max(dimensions, key=lambda k: (dimensions[k], k == "g", k))
        values = []
        included = []
        for value, u, row in rows:
            if unit != u:
                rejected.append(dict(row, reason="Different measurement dimension"))
                continue
            values.append(value)
            included.append(dict(row, value=fmt(value)))
        count = len(values)
        mean = sum(values) / count
        sd = (sum((x - mean) ** 2 for x in values) / count).sqrt()
        pct = D(str((preferences or {}).get(name, 100)))
        results[name] = dict(
            dish=dish,
            unit=unit,
            found=len(refs),
            matches=count,
            excluded=rejected,
            rows=included,
            reference_ids=[r["id"] for r in included],
            target=[fmt(min(values)), fmt(max(values))],
            central=fmt(mean),
            mean=fmt(mean),
            median=fmt(median(values)),
            deviation=fmt(sd),
            confidence="single reference"
            if count == 1
            else "low"
            if count < 3 or sd > mean / 3
            else "moderate",
            personal=fmt(mean * pct / 100) if name in (preferences or {}) else None,
            percent=fmt(pct),
            scale=[fmt(confirmed[refs[0].main])] * 2
            if refs[0].main in confirmed
            else [],
            scaling=refs[0].main,
            scale_unit=units.get(refs[0].main),
        )
    return results, problems
