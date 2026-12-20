"""Scale measured amounts from matching published dishes before guessing."""
import re
from collections import Counter, defaultdict
from decimal import Decimal as D, InvalidOperation
from statistics import median

from .batch import ADJUST, practical
from .measures import canonical, VOLUME

CHAI = {"masala chai", "masala tea", "spiced tea", "chai", "milk tea", "मसाला चाय", "चाय", "tea"}
ALIASES = {
    "tea powder": "tea", "black tea": "tea", "black tea leaves": "tea",
    "tea leaf": "tea", "chai patti": "tea", "चायपत्ती": "tea",
    "green cardamom": "cardamom", "cardamom pods": "cardamom",
    "elaichi": "cardamom", "इलायची": "cardamom",
}
# Measured subset, 240 ml per cup. See docs/catalog.md for original ranges.
CHAI_ROWS = [
    {"milk": (240,"ml"), "water": (240,"ml"), "cardamom": (3,"pod")},
    {"milk": (240,"ml"), "water": (240,"ml"), "cardamom": (2.5,"pod"), "tea": (2.5,"tsp")},
    {"milk": (250,"ml"), "water": (250,"ml"), "tea": (2,"tsp")},
    {"milk": (200,"ml"), "water": (300,"ml"), "tea": (2,"tsp")},
]


def name(row):
    key = canonical(row["ingredient"])
    return ALIASES.get(key, key)


def measured(rows):
    counts = Counter(map(name, rows))
    result = {}
    for row in rows:
        key = name(row)
        if (counts[key] != 1 or row.get("estimated") or row.get("upper")
                or row.get("decision") in {"accepted", "rejected"}
                or row.get("role") in {"conditional", "optional"}):
            continue
        try:
            value = D(str(row.get("quantity")))
        except InvalidOperation:
            continue
        unit = (row.get("unit") or "").lower().strip()
        if unit == "kg":
            value, unit = value * 1000, "g"
        if key == "cardamom" and unit in {"pods", "piece", "pieces"}:
            unit = "pod"
        if value.is_finite() and 0 < value <= 100000 and unit in {*VOLUME, "g", "piece", "pod"}:
            result[key] = value, unit
    return result


def scale(current, other, chai):
    def normalized(pair):
        value, unit = pair
        if unit in VOLUME:
            return D(str(value)) * VOLUME[unit], "ml"
        return D(str(value)), unit

    common = sorted(current.keys() & other.keys())
    ratios = {}
    for key in common:
        a, u = normalized(current[key])
        b, v = normalized(other[key])
        if u == v:
            ratios[key] = a / b
    if chai:
        liquids = [k for k in ("water", "milk") if k in ratios and current[k][1] in VOLUME]
        if liquids:
            return (sum(normalized(current[k])[0] for k in liquids) /
                    sum(normalized(other[k])[0] for k in liquids))
    if ratios and max(ratios.values()) <= min(ratios.values()) * 2:
        return median(ratios.values())


def suggest(items, dish, published):
    current = measured(items)
    counts = Counter(map(name, items))
    title = (dish or "").strip().lower()
    chai = title in CHAI and bool({"milk", "water"} & current.keys())
    if not title and "tea" in counts and "milk" in current:
        chai = True
    targets = [
        row for row in items
        if (not row.get("quantity") or
            (chai and name(row) == "tea" and row.get("estimated") and row.get("unit") == "ml"))
        and not row.get("spoken_quantity") and counts[name(row)] == 1
        and not row.get("upper") and row.get("role") not in {"optional", "conditional"}
        and not ADJUST.search(row.get("phrase") or "")
        and not re.search(r"twice|double|half",
                          row.get("phrase") or "", re.I)
    ]
    if not current or not targets or not (title or chai):
        return
    titles = CHAI if chai else {title}
    public = [measured(rows) for rows in published(titles)] if published else []
    for row in targets:
        key = name(row)
        samples = defaultdict(list)
        for other in public + (CHAI_ROWS if chai else []):
            if key not in other:
                continue
            ratio = scale(current, other, chai)
            if ratio is None or not D("0.01") <= ratio <= 100:
                continue
            value, unit = other[key]
            amount = D(str(value)) * ratio
            if unit in VOLUME:
                amount *= VOLUME[unit]
                unit = "ml"
            if D("0.01") <= amount <= 100000:
                samples[unit].append(amount)
        if not samples:
            continue
        unit, values = max(samples.items(), key=lambda pair: len(pair[1]))
        center = median(values)
        consistent = [v for v in values if center / 2 <= v <= center * 2]
        if len(consistent) < 2:
            continue
        value = median(consistent)
        if unit == "ml" and value < 30:
            value, unit = value / 5, "tsp"
        quantity = str(max(1, round(value))) if unit == "pod" else practical(value, unit)
        note = f"Scaled from {len(consistent)} matching recipes"
        row.update(quantity=quantity, unit=unit, estimated=True, note=note, comparison=note)
