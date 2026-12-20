"""Validate source-local measurements independently from model-supplied semantics."""

import re
from decimal import Decimal as D

from .averages import fmt
from .language import NUM, clean
from .measures import MEASURES

UNITS = {w: k for k, aliases in MEASURES.items() for w in aliases.split()}
UNITS.update(
    {
        w: k
        for k in ("kg", "g", "ml", "litre", "tsp", "tbsp")
        for w in [k] + [v for v, n in NUM.items() if n == k]
    }
)
UNITS.update(dict.fromkeys("piece pieces pc pcs whole नग टुकड़ा टुकड़े".split(), "piece"))
FRACTIONS = {
    "¼": "0.25",
    "½": "0.5",
    "¾": "0.75",
    "quarter": "0.25",
    "sava": "1.25",
    "sawa": "1.25",
    "सवा": "1.25",
    "पौना": "0.75",
    "पौने": "0.75",
    "pauna": "0.75",
    "paune": "0.75",
    "छह": "6",
    "छे": "6",
    "panch": "5",
    "छः": "6",
    "पाँच": "5",
    "paanch": "5",
    "aadha": "0.5",
    "aadhi": "0.5",
    "adhi": "0.5",
    "आधी": "0.5",
    "डेढ": "1.5",
    "डेढ़": "1.5",
    "derh": "1.5",
    "a": "1",
    "an": "1",
}
NUMBER = r"\d{1,7}(?:\.\d{1,6})?"
RANGE = r"(?:से|se|to|through|[-–—])"
SERVE = re.compile(
    r"\b(?:into|in|onto|to) (?:a |the |\d+ |one )?(?:glass(?:es)?|cups?|plates?|bowls?|jars?|pans?|pots?)\b(?! of )|(?:ग्लास|गिलास|कटोरी|प्लेट|कटोरे|glass|bowl|plate) (?:में|mein|me)\s*(?!भर)|\bserves? \d",
    re.I,
)
OPTION = re.compile(
    r"\b(?:optional(?:ly)?|if desired|if you (?:like|want)|can also add|chahe|chaho)\b|वैकल्पिक|चाहें|चाहो|डाल सकते|चाहिए तो"
)
CONDITION = re.compile(
    r"\b(?:if|unless|agar|yadi|as needed|only when)\b|अगर|यदि|ज़रूरत पड़|जरूरत पड़|आवश्यकता\s*(?:अनुसार|नुसार|के)|जरूरत के हिसाब|ज़रूरत के हिसाब|zaroorat ke|zarurat ke|as required"
)


def usage(text):
    s = clean(text)
    return (
        "optional"
        if OPTION.search(s)
        else "conditional"
        if CONDITION.search(s)
        else "required"
    )


def tokens(s):
    s = re.sub(r"^a half\b", "half", clean(s))
    s = re.sub(r"\b(?:a|one) quarter(?: of a)?\b", "0.25", s)
    s = re.sub(r"\b(?:a )?half of (?:a |an )?", "0.5 ", s)
    s = re.sub(r"(\d)([¼½¾])", r"\1 \2", s)
    s = re.sub(r"\bthree quarters?\b", "0.75", s)
    s = re.sub(
        r"\b(\d+)\s*/\s*(\d+)\b",
        lambda m: fmt(D(m[1]) / D(m[2])) if int(m[2]) else "invalid",
        s,
    )
    s = re.sub(r"(?<=\d)[-–—](?=\d)", " to ", s)
    words = [FRACTIONS.get(w, NUM.get(w, w)) for w in s.split()]
    s = " ".join(words)
    s = re.sub(r"\b(\d+) 100\b", lambda m: str(int(m[1]) * 100), s)
    s = re.sub(r"\b(\d+) (?:point|decimal|दशमलव) (\d+)\b", r"\1.\2", s)
    s = re.sub(r"\b(\d+) and 1 0\.5\b", r"\1.5", s)

    s = re.sub(r"(\d+) (?:and )?0\.(25|5|75)(?!\d)", r"\1.\2", s)
    return s


def parse(s):
    s = tokens(s)
    informal = re.fullmatch(
        rf"(?:({NUMBER}) )?(pinch(?:es)?|chutki|चुटकी|handfuls?|mutthi|muthi|मुट्ठी|मुठ्ठी)(?: भर| bhar)?", s
    )
    if informal and D(informal[1] or "1") > 0:
        unit = "pinch" if informal[2].startswith(("pinch", "chutki", "चुटकी")) else "handful"
        return dict(quantity=fmt(informal[1] or "1"), unit=unit)
    m = re.fullmatch(rf"({NUMBER})(?: {RANGE} ({NUMBER}))?(?: (\S+))?", s)
    if not m or not D(m[1]):
        return {}
    unit = UNITS.get(m[3]) if m[3] else "piece"
    if not unit or m[2] and D(m[2]) <= D(m[1]):
        return {}
    result = dict(quantity=fmt(m[1]), unit=unit)
    if m[2]:
        result["upper"] = fmt(m[2])
    return result


def bind(source, spoken, evidence="", previous=""):
    """Only accept contiguous measurements next to the actual food mention."""
    text = clean(source)
    noun = clean(spoken)
    if not noun:
        return {}
    if not re.search(r"\s", noun) and (
        noun in UNITS
        or re.fullmatch(r"minutes?|seconds?|degrees?|servings?|मिनट|सेकंड|डिग्री", noun)
    ):
        return {}
    hit = list(re.finditer(r"(?<!\S)" + re.escape(noun) + r"(?=[\s,।.!?]|$)", text))
    quoted = clean(evidence)
    # Model sometimes quotes a descriptive noun together with its count.
    if quoted and noun.startswith(quoted + " ") and noun in text:
        noun = noun[len(quoted) + 1 :]
        hit = list(re.finditer(r"(?<!\S)" + re.escape(noun) + r"(?=[\s,।.!?]|$)", text))
    for match in sorted(
        hit, key=lambda m: not (quoted and text[: m.start()].strip().endswith(quoted))
    ):
        left = text[: match.start()].strip()
        if (
            not left
            and previous
            and not SERVE.search(clean(previous))
            and not re.search(r"[।.!?]$", previous.strip())
        ):
            left = clean(previous)
        if SERVE.search(left) and re.search(
            r"(?:glasses|glass|cups?|bowls?|ग्लास|गिलास|कटोरी)$", left
        ):
            continue
        if re.search(
            r"(?:serves?|for|at|yield|makes)\s+(?:\d+|one|two|three|four)$", left
        ):
            continue
        prefix = re.split(r"[,;।!?]", left)[-1].split()
        while prefix and prefix[-1] in (
            "of",
            "more",
            "additional",
            "extra",
            "और",
            "optional",
            "optionally",
            "fresh",
            "cold",
            "chopped",
            "ripe",
            "ठंडा",
            "ताज़ा",
            "बड़े",
            "छोटे",
            "large",
            "medium",
            "small",
            "about",
            "approximately",
        ):
            prefix.pop()
        for n in range(min(6, len(prefix)), 0, -1):
            phrase = " ".join(prefix[-n:])
            found = parse(phrase)
            if found:
                if n < len(prefix) and prefix[-n - 1] in ("से", "to", "se", "-", "–"):
                    break
                return found
        tail = text[match.end() :].strip(" :,-")
        if (
            quoted
            and (tail == quoted or tail.startswith(quoted + " "))
            and not re.match(
                r"(?:minutes?|seconds?|hours?|degrees?|मिनट|घंटे|सेकंड|डिग्री|servings?)",
                tail[len(quoted) :].strip(),
            )
        ):
            found = parse(quoted)
            if found and not SERVE.search(text):
                return found
    return {}


def decorate(batch, extras, conversation):
    from .batch import metric

    for d in extras:
        q, u = d.get("quantity"), d.get("unit")
        if q:
            q, u = metric(q, u)
            q = fmt(q)
        batch["items"].append(
            dict(
                ingredient=d["ingredient"],
                quantity=q,
                unit=u,
                role=d["role"],
                estimated=d["status"] == "INFERRED",
                spoken_quantity=q,
                upper=fmt(metric(d["upper"], d["unit"])[0]) if d.get("upper") else None,
                phrase=d["phrase"],
                ids=[d["id"]],
                recorded=[],
                note="",
                status=d["status"] if q else "NEEDS_CONFIRMATION",
            )
        )
    for item in batch["items"]:
        item.setdefault("role", "required")
        item["category"] = conversation.get("categories", {}).get(
            item["ingredient"], "other"
        )
        if not item["quantity"] and not item["note"]:
            item["note"] = (
                "Adjust only if needed. Amount not specified."
                if item["role"] == "conditional"
                else "No reliable amount for this batch. Enter your measure."
            )
        if item.get("upper") and item.get("estimated"):
            item["estimated"] = False
            item["status"] = "NEEDS_CONFIRMATION"
            item["note"] = "Approximate spoken range. Check before saving."
        if item["unit"] == "pinch":
            item["note"] = "A pinch varies. Adjust gradually or calibrate your measure."
        if item["unit"] == "handful":
            item["note"] = "Hand sizes vary. Calibrate or enter a measured amount."
    present = {i["ingredient"] for i in batch["items"]}
    batch["optional"] = [i for i in batch["optional"] if i["ingredient"] not in present]
