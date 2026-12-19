"""Reconcile spoken directions in chronological order without writing cooking events."""

import json
import re
from uuid import UUID, uuid5

from .language import NEGATIVE, NUM, UNCLEAR, amount, clean, foods, ingredient_names
from .measures import MEASURES

BOUNDARY = re.compile(
    r"(?<=ले लो) |(?<=डाल दो) |(?<=डालना) |(?<=डाल देना) |(?<=डालेंगे) |"
    r"(?<=बनाएंगे) |(?<=बनायेंगे) |(?<=पकने दो) |(?<=daal do) |(?<=le lo) |"
    r"\s+(?=सबसे पहले |अब इसमें |फिर इसमें |then add |now add )",
    re.IGNORECASE,
)
DIRECTION = re.compile(
    r"डाल|ले लो|लेंगे|लेना|ली है|लिया|रखें|मिला|daal|dalna|dalo|le lo|lena|lenge|add|take|use|put|to taste|स्वाद|ઉમેર|નાખ"
)
CUE = re.compile(
    r"सीटी|सिटी|गैस पर|ढक्कन|कुकर बंद|whistle|lid|stove|flame|मिनट|minutes?|seconds?|जब तक|होने तक|नरम|मुलायम|आँ?च|आंच|पकने|पकाना|भून|सूख|गाढ़|until|simmer|stir|heat|soft|thick|cook|roast"
)
FILLER = re.compile(r"^(?:और|फिर|अब|and|then|aur|phir|like|लाइक)?$")


def measure(text):
    # These corruptions are plausible only between a count and a compatible food.
    # The phonetic alternatives below are NEVER committed to the event log.
    candidate = re.sub(r"(?<!\S)(?:आई|ऐक|एक्क) (?=किलो |केजी |लीटर )", "एक ", text)
    candidate = re.sub(r"(?<!\S)(?:च मार्क|च मच|चमच्) ", "चम्मच ", candidate)
    words = candidate.split()
    for i in range(1, len(words) - 1):
        number = NUM.get(words[i - 1], words[i - 1])
        if not number.isdigit() or not foods(words[i + 1]):
            continue
        if words[i] == "खेती" and 0 < int(number) <= 10:
            words[i] = "kg"
        if (
            words[i] == "मूल"
            and int(number) >= 10
            and foods(words[i + 1])[0] in {"milk", "water", "oil", "cream"}
        ):
            words[i] = "ml"
    repaired = " ".join(words)
    q, unit = amount(repaired)
    if q:
        return str(q), unit, repaired != text
    for i, token in enumerate(words[1:], 1):
        unit = next(
            (u for u, names in MEASURES.items() if token in names.split()), None
        )
        count = NUM.get(words[i - 1], words[i - 1])
        if unit and re.fullmatch(r"\d{1,6}(?:\.\d+)?", count) and float(count) > 0:
            return count, unit, repaired != text
    return None, None, False


def speech_records(db, sid):
    return list(
        db.execute(
            """
        SELECT s.recording,s.id,r.id,r.data,r.outcome,s.timestamp
        FROM segments s JOIN reasoning r ON s.id=r.segment
        WHERE s.session=? AND s.source='speech' AND r.outcome!='superseded'
        ORDER BY s.rowid,r.rowid""",
            (str(sid),),
        )
    )


def recover(records, state, catalog=()):
    active = []
    for e in state["history"]:
        if e.action == "undo":
            active.pop()
        else:
            active.append(e)
    live = {str(e.id) for e in active}
    plans = {str(e.id) for e in state["planned"]}
    rows, steps, covered = [], [], []
    previous = None
    fragment = ""
    recording = None
    for rid, segment, pid, raw, outcome, stamp in records:
        if recording != rid:
            previous, fragment, recording = None, "", rid
        p = json.loads(raw)
        action = p["action"]
        accepted = outcome == "accepted"
        if (
            outcome in {"dismissed", "unknown"}
            or accepted
            and (pid not in live or action == "plan" and pid not in plans)
            or action
            in {"remove", "replace", "correct", "confirm", "completion", "cue"}
            or accepted
            and action == "add"
            or p["summary"] == "Household conversation"
        ):
            previous, fragment = None, ""
            continue
        phrase = p["phrase"]
        parts = [part for part in BOUNDARY.split(phrase) if part.strip()]
        for index, part in enumerate(parts):
            text = clean(part)
            from .quantities import SERVE
            if SERVE.search(text) and not foods(text):
                previous, fragment = None, ""
                if outcome == "pending":
                    covered.append(pid)
                continue
            if FILLER.fullmatch(text):
                if outcome == "pending":
                    covered.append(pid)
                continue
            if re.search(NEGATIVE, text) and not re.search(
                r"जब तक|नहीं हो जाती|until", text
            ):
                previous, fragment = None, ""
                continue
            names = ingredient_names(text, catalog)
            if (
                len(names) > 1
                and not measure(text)[0]
                and re.search(r"boil water|पानी बॉयल|पानी उबाल", text)
            ):
                names = ["water"]
            if len(names) > 1:
                # Bind a measure to the closest food instead of the last mention.
                words = text.split()
                for j, word in enumerate(words):
                    if any(
                        word in choices.split() for choices in MEASURES.values()
                    ) or NUM.get(word, word) in {"g", "kg", "ml", "litre"}:
                        after = foods(" ".join(words[j + 1 : j + 4]))
                        before = foods(" ".join(words[max(0, j - 4) : j]))
                        if after or before:
                            names = [after[0] if after else before[-1]]
                            break
            q, unit, approx = measure(text)
            from .quantities import usage,bind
            bound = {}
            if len(names)==1:
                noun = next((t for t in text.split() if names[0] in foods(t)),names[0])
                bound=bind(text,noun)
                if SERVE.search(text) and not bound:
                    previous,fragment=None,""
                    continue
                if bound and (not q or bound.get("upper")):
                    q,unit=bound["quantity"],bound["unit"]
            name = (
                names[-1]
                if names
                else (p.get("ingredient") if len(parts) == 1 else None)
            )
            if (
                name
                and not names
                and all(word in NUM or word.isdigit() for word in name.split())
            ):
                name = None
            if not names and q and (name == text or re.match(r"^(?:like|लाइक) ", text)):
                name = None
            if not q and fragment:
                q, unit, approx = measure(fragment + " " + text)
            if not q and p.get("quantity") and len(parts) == 1:
                q, unit = str(p["quantity"]), p["unit"]
            if (
                not name
                and q
                and previous
                and not previous["quantity"]
                and not CUE.search(text)
                and len(text.split()) <= 5
                and all(
                    w in NUM
                    or w.isdigit()
                    or w in {"like", "लाइक", "about", "लगभग", "और"}
                    or any(w in a.split() for a in MEASURES.values())
                    for w in text.split()
                )
            ):
                previous.update(
                    quantity=q,
                    unit=unit,
                    status="INFERRED"
                    if approx or re.search(r"like|लाइक|लगभग|about", text)
                    else "CONFIRMED",
                )
                if outcome == "pending":
                    covered.append(pid)
                previous, fragment = None, ""
                continue
            if not name and not CUE.search(text):
                if (
                    outcome == "pending"
                    and not q
                    and not p.get("ingredient")
                    and action == "add"
                    and not re.search(UNCLEAR, text)
                ):
                    covered.append(pid)
                if q or any(w in NUM or w.isdigit() for w in text.split()):
                    fragment = (fragment + " " + text)[-100:]
                    if outcome == "pending":
                        covered.append(pid)
                else:
                    fragment = ""
                if outcome == "pending" and action == "instruction":
                    covered.append(pid)
                continue
            fragment = ""
            # Retain conditions but don't count "until carrots soften" as a new addition.
            usable = name and (
                q
                or DIRECTION.search(text)
                or action in {"plan", "add"}
                or re.search(UNCLEAR, text)
                and not CUE.search(text)
            )
            if re.search(r"बनाएंगे|बनायेंगे|making ", text) and not q:
                usable = False
            if names and re.search(r"बॉयल|बॉइल|चॉप्ड|गर्म|boil|chopped|heat", text):
                usable = True
            if not usable and names and len(text.split()) == 1 and action == "ignore":
                usable = True
            if not usable and not CUE.search(text):
                previous = None
                continue
            key = pid if index == 0 else str(uuid5(UUID(pid), str(index)))
            if usable:
                approx = approx or bool(
                    re.search(
                        r"maybe|perhaps|about|roughly|लगभग|शायद|\?", part, re.IGNORECASE
                    )
                )
                previous = {
                    "id": key,
                    "segment": segment,
                    "role": usage(text),
                    "upper": bound.get("upper"),
                    "ingredient": name,
                    "phrase": part,
                    "quantity": q,
                    "unit": unit,
                    "status": ("INFERRED" if approx else "CONFIRMED")
                    if q
                    else "PENDING",
                }
                rows.append(previous)
            else:
                previous = None
            if outcome == "pending":
                covered.append(pid)
            if not accepted or action == "plan" or len(parts) > 1:
                steps.append(
                    {
                        "id": key,
                        "parent": pid,
                        "segment": segment,
                        "timestamp": stamp,
                        "text": part,
                        "ingredient": name if usable else None,
                        "cue": bool(CUE.search(text)),
                    }
                )
    return {"rows": rows, "steps": steps, "covered": list(dict.fromkeys(covered))}
