"""Conservative single-turn extraction against compact session memory."""

import re
import unicodedata
from decimal import Decimal

from ..models.context import Extraction, Proposal
from .parser import DONE, GROUPS

NAMES = {
    **{k: GROUPS[k] for k in ("carrots", "milk", "sugar", "ghee", "cardamom", "salt")},
    "tea": "chai tea चाय चायपत्ती",
    "ginger": "ginger adrak अदरक",
    "water": "water paani pani पानी",
    "potatoes": "aloo alu potato potatoes आलू",
    "wheat flour": "atta आटा flour",
    "rice": "rice chawal चावल",
    "moong dal": "moong mung मूंग मूँग",
    "lentils": "dal daal दाल lentils",
    "poha": "poha पोहा",
    "peanuts": "peanuts moongfali मूंगफली",
    "oil": "oil tel तेल",
    "turmeric": "turmeric haldi हल्दी",
    "cumin": "jeera cumin जीरा",
    "chilli": "chilli mirch मिर्च",
    "coriander": "dhaniya coriander धनिया",
    "onions": "onion onions pyaz प्याज",
    "tomatoes": "tomato tomatoes tamatar टमाटर",
    "garlic": "garlic lahsun लहसुन",
    "paneer": "paneer पनीर",
    "yogurt": "dahi yogurt curd दही",
    "butter": "butter makhan मक्खन",
    "jaggery": "gur gud jaggery गुड़",
    "almonds": "badam almonds बादाम",
    "raisins": "kishmish raisins किशमिश",
    "saffron": "kesar saffron केसर",
    "pepper": "pepper कालीमिर्च",
    "mustard seeds": "rai सरसों mustard",
    "gram flour": "besan बेसन",
    "toor dal": "toor arhar अरहर तूर",
    "peas": "peas matar",
    "fenugreek": "methi fenugreek",
    "cream": "cream malai",
    "semolina": "suji sooji semolina सूजी",
}
FOOD = {word: key for key, words in NAMES.items() for word in words.split()}
FOOD.update(
    {
        "ગાજર": "carrots",
        "ઘી": "ghee",
        "ખાંડ": "sugar",
        "દૂધ": "milk",
        "મીઠું": "salt",
        "પાણી": "water",
        "ચોખા": "rice",
        "તેલ": "oil",
        "બેસન": "gram flour",
    }
)
NUM = {
    word: key
    for key, words in GROUPS.items()
    if key not in NAMES
    for word in words.split()
}
FOOD.update(
    {
        "maggi_masala": "maggi masala",
        "maggi": "maggi noodles",
        "maggie": "maggi noodles",
        "मैगी": "maggi noodles",
        "मग्गी": "maggi noodles",
        "मैग्गी": "maggi noodles",
        "ऑइल": "oil",
        "ऑयल": "oil",
        "ओआईएल": "oil",
        "आयल": "oil",
        "ओनियंस": "onions",
        "अनियन": "onions",
        "ऑनियन": "onions",
        "कैरट": "carrots",
    }
)
FOOD.update(
    {
        "सुगर": "sugar",
        "शुगर": "sugar",
        "सक्कर": "sugar",
        "चीनि": "sugar",
        "मिल्क": "milk",
        "दुध": "milk",
        "कैरेट": "carrots",
        "गाजरें": "carrots",
        "गाजरों": "carrots",
        "gaajar": "carrots",
        "चीनीं": "sugar",
    }
)
NUM.update(
    {
        alias: value
        for value, words in {
            "1": "वन इक aek",
            "2": "टू टु त्वो दो",
            "3": "थ्री",
            "4": "फोर",
            "5": "फाइव",
            "6": "six chhe che छह छः सिक्स",
            "7": "seven saat सात सेवन",
            "8": "eight aath आठ एट",
            "9": "nine nau नौ नाइन",
            "10": "टेन",
            "12": "twelve बारह barah",
            "15": "fifteen pandrah पंद्रह",
            "20": "ट्वेंटी",
            "25": "twenty-five पच्चीस pachis",
            "40": "forty चालीस chalis",
            "50": "फिफ्टी पचास",
            "60": "sixty साठ",
            "75": "पचहत्तर",
            "100": "हंड्रेड हन्ड्रेड हंड्रड so sou",
            "250": "ढाईसौ",
            "0.5": "आधे aadhi आधा हाफ",
            "1.5": "डेढ़ dedh",
            "2.5": "ढाई dhai",
            "kg": "केजी किलोस किलोग्राम किग्रा केजि kgs kilos किलो",
            "g": "ग्राम ग्रैम ग्राम्स ग्रामस ग्राम् grams gms grm जीएम",
            "ml": "एमएल एमल मिलीलीटर मिलिलीटर मिलीलीटर्स milliliter millilitre mls",
            "litre": "लीटर लिटर लीटर्स ltr ltrs lit",
        }.items()
        for alias in words.split()
    }
)
NUM.update({"सवा":"1.25","sava":"1.25","sawa":"1.25","पौना":"0.75","pauna":"0.75","पौने":"0.75","paune":"0.75","पांच":"5","पाँच":"5","डेढ़":"1.5","डेढ":"1.5"})
NUM.update({"तीस": "30", "thirty": "30", "tees": "30"})
NUM.update(
    {
        "એક": "1",
        "બે": "2",
        "ત્રણ": "3",
        "અડધું": "0.5",
        "કિલો": "kg",
        "ગ્રામ": "g",
        "લિટર": "litre",
        "સો": "100",
    }
)
DISH = r"ગાજરનો હલવો|besan ladoo|khaman dhokla|dhokla|ढोकला|सूजी हलवा|दाल तड़का|पनीर बटर मसाला|उपमा|पुलाव|पकोड़ा|मेथी पराठा|सब्जी का सूप|suji halwa|sooji halwa|dal tadka|paneer butter masala|upma|pulao|pakora|methi paratha|vegetable soup|carrot halwa|rice kheer|gajar ka halwa|masala chai|moong dal halwa|aloo paratha|khichdi|poha|kheer|halwa|गाजर का हलवा|मसाला चाय|मूंग दाल हलवा|आलू पराठा|खिचड़ी|पोहा|खीर|हलवा"
MEASURE = re.compile(
    r"(?<!\S)(\d{1,8}(?:\.\d{1,6})?)( 100)?\s*(kg|g|ml|litre|tsp|tbsp)(?!\S)"
)
UNCLEAR = r"आवश्यक|as needed|zara sa|itna sa|andaz se|zarurat|થોડ|અંદાજ|ચમચી|વાટકી|as required|to taste|जरूरत|ज़रूरत|bowl|cup|katori|thod[ai]|mutthi|chutki|katora|chamach|swad|swaad|andaaz|andaz|handful|pinch|some|little|spoon|थोड़|चुटकी|कटोर|मुट्ठी|चम्मच|स्वाद|अंदाज"
CHANGE = r"^(?:no\b|nahi|nahin|actually|correct|instead|नहीं|सुधार)"
STEP = r"\b(?:chop|grate|roast|mix|stir|boil|simmer|cook|fry|bhuno|bhun|ubaal|ubalo|kaat|milao|hilao|kas|pakao|knead|saute|grating|chopped|grated|roasted|stirred|mixed|boiled|simmered|chopping|stirring|mixing|boiling|simmering|roasting)\b|भून|उबाल|मिला|काट|कद्दूकस|चलाओ|पकाओ|jab tak|jab ghee|until |होने तक|जब "
OBS = r"smells?|aroma|fragrant|consistency|silky|glossy|turns? golden|looks? (?:thick|dark|dry|ready)|softened|गाढ़ा|महक|खुशबू|सुनहरा|नरम है|sookh gaya|sukh gaya|सूख गया|alag ho gaya|अलग हो गया|has thickened|is golden|taiyar hai|तैयार है|is ready"
ACTUAL = r"ઉમેર્યું|ઉમેરી|નાખ્યું|નાખી|ली है$|लिया है$|^(?:i |we )?(?:added|put in)\b|(?:daal|dal) (?:di|diya|diye)(?: hai)?$|डाल (?:दी|दिया|दिए)(?: है)?$| added$"
PLAN = r"will add|going to add|baad mein|later|daalenge|dalenge|daalna hai|डालेंगे|बाद में|डालना है"
NEGATIVE = r"\b(?:mat|not|never|don't|dont|nahi|nahin|without)\b|नहीं|मत |अभी नहीं"


def clean(text):
    text = "".join(
        str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text.lower()
    )
    text = unicodedata.normalize("NFC", text)
    text = re.sub(r"(?<=\d),(?=\d{3}(?:\D|$))", "", text)
    text = re.sub(r"(?<=\d)(?=[a-zA-Zऀ-ॿ])", " ", text)
    for pattern, replacement in [
        (r"के जी|किलो ग्राम|kilo grams?|k g", "kg"),
        (r"एम एल|मि ली|मिली लीटर|मिली लिटर|m l|milli lit(?:er|re)s?", "ml"),
        (r"two hundred and fifty|दो सौ पचास|do sau pachas", "250"),
        (r"one and a half|एक और आधा", "1.5"),
        (r"half a", "half"),
    ]:
        text = re.sub(r"(?<!\S)(?:" + pattern + r")(?![^\s।,.!?])", replacement, text)
    return " ".join(text.strip(" ।.,!?").split())


def foods(text):
    text = re.sub(
        r"(?:maggi|maggie|मैगी|मग्गी|मैग्गी) (?:masala|मसाला)", "maggi_masala", text
    )
    text = re.sub(r"(moong|mung|मूंग|मूँग) (dal|daal|दाल)", r"\1", text)
    text = re.sub(r"(toor|arhar|अरहर|तूर) (dal|daal|दाल)", r"\1", text)
    return list(
        dict.fromkeys(FOOD[w] for w in text.split() if w in FOOD and w != "daal")
    )


def ingredient_names(text, catalog=()):
    """Keep specific food phrases intact, including names outside the dictionary."""
    names = foods(text)
    for term in sorted(catalog, key=len, reverse=True):
        if re.search(r"(?<!\S)" + re.escape(term) + r"(?!\S)", text):
            rest = text.replace(term, " ")
            if not foods(rest) and (" " in term or not names):
                return [term]
    # Only consider a short noun phrase next to a measure or an explicit addition.
    from .measures import MEASURES

    body = re.sub(r"^(?:(?:now|then|i|we) )*(?:add|take|put|use|added) ", "", text)
    vague = re.match(r"^(?:some|a little|a bit of|a few) ", body)
    words = body[vague.end() :].split() if vague else body.split()
    for i in range(1, len(words)):
        if not re.fullmatch(r"\d+(?:\.\d+)?", NUM.get(words[i - 1], words[i - 1])):
            continue
        if NUM.get(words[i]) in {"kg", "g", "ml", "litre"} or any(
            words[i] in v.split() for v in MEASURES.values()
        ):
            if i == 1:
                words = words[2:]
                if words[:1] == ["of"]:
                    words = words[1:]
            elif i == len(words) - 1:
                words = words[:-2]
            else:
                return names
            break
    else:
        if not vague or body == text:
            return names
    if not 1 <= len(words) <= 3 or any(
        not re.fullmatch("[a-z-]+", w)
        or w in NUM
        or w
        in {
            "a",
            "the",
            "and",
            "or",
            "more",
            "another",
            "this",
            "that",
            "it",
            "of",
            "to",
            "for",
            "in",
            "on",
            "with",
            "until",
            "minutes",
            "seconds",
            "then",
            "add",
            "some",
            "like",
            "about",
            "around",
            "roughly",
            "please",
            "only",
            "now",
            "hot",
            "cold",
            "fresh",
            "finely",
            "chopped",
            "grated",
            "sliced",
            "boiled",
            "diced",
            "dry",
            "warm",
            "small",
            "large",
            "medium",
            "extra",
        }
        for w in words
    ):
        return names
    if not names or (
        len(names) == 1
        and len(words) > 1
        and words[-1] in FOOD
        and not foods(" ".join(words[:-1]))
    ):
        return [" ".join(words)]
    return names


def amount(text):
    line = " ".join(NUM.get(w, w) for w in text.replace(",", " ").split())
    matches = list(MEASURE.finditer(line))
    if not matches:
        return None, None
    m = matches[-1]
    value = Decimal(m[1]) * (100 if m[2] else 1)
    return (value, m[3]) if 0 < value < 100000000 else (None, None)


def measured_clauses(phrase):
    text = clean(phrase)
    if re.search(NEGATIVE, text) or re.search(CHANGE, text):
        return [phrase]
    words = phrase.split()
    boundary = 0
    clauses = []
    for i in range(1, len(words)):
        if not foods(clean(words[i - 1])):
            continue
        if not amount(clean(" ".join(words[boundary:i])))[0]:
            continue
        tail = clean(" ".join(words[i : i + 6]))
        if (
            re.match(r"^(?:\d|one |two |एक |दो |ek |do |three |तीन |टू |थ्री )", tail)
            and amount(tail)[0]
            and foods(tail)
        ):
            clauses.append(" ".join(words[boundary:i]))
            boundary = i
    return clauses + [" ".join(words[boundary:])] if clauses else [phrase]


class Local:
    def extract(self, req):
        full = clean(req.text)
        dish = re.search(r"(?<!\S)(" + DISH + r")(?!\S)", full)
        dish = dish[0] if dish and not amount(full)[0] else None
        title = re.fullmatch(
            r"(?:(?:today )?(?:i am|we are|i.m|we.re) making |aaj bana rahe hain |dish[: ]+)([\w &’-]{2,90})",
            full,
        )
        if title and not amount(full)[0]:
            dish = title[1]
        if not dish and not amount(full)[0]:
            dish = next(
                (
                    d
                    for d in req.context.get("catalog_titles", [])
                    if d.casefold() == full
                ),
                None,
            )
        if not re.search(r"[।.!]\s+\S", full) and (
            re.search(CHANGE, full)
            or re.search(NEGATIVE, full)
            and not re.search(ACTUAL, full)
        ):
            parts = [req.text]
        else:
            parts = re.split(
                r"(?:[;।!]|(?<!\d)\.|,(?!\d)|(?<!थोड़ा)(?<!थोड़ी)(?<!thoda)(?<!thodi)\s+(?:and then|and|then|phir|aur|और|फिर)\s+(?!daal|dal |डाल|add more))",
                req.text,
                flags=re.I,
            )
        # ASR frequently omits punctuation between successive measured foods.
        parts = [clause for part in parts for clause in measured_clauses(part)]
        parts = [x.strip() for x in parts if clean(x)][:32] or [req.text]
        shared = bool(re.search(ACTUAL, full)) and not re.search(NEGATIVE, full)
        shared = shared and not re.search(
            r"maybe|perhaps|should|might|about|roughly|[?;]", full
        )
        events = []
        for part in parts:
            event = self.clause(req, part, shared and len(parts) > 1, len(parts) == 1)
            if (
                events
                and not event.ingredient
                and event.action == "add"
                and events[-1].action == "add"
                and events[-1].ingredient
                and re.search(r"more|थोड़[ीा] और|thod[ai] aur", clean(part))
            ):
                event = event.model_copy(update={"ingredient": events[-1].ingredient})
            events.append(event)
        return Extraction(dish=dish, events=events)

    def clause(self, req, part, shared, single):
        text = clean(part)
        ctx = req.context
        names = ingredient_names(
            text.replace(",", " "), ctx.get("catalog_ingredients", [])
        )
        name = names[0] if len(names) == 1 else None
        ids = [req.segment_id]
        q, unit = amount(text)
        last = ctx.get("focus") if single else None
        pending = ctx["pending"]
        previous = ctx["recent"][-1] if ctx["recent"] else None

        def make(action, reason, review=False, **kw):
            status = (
                "ignored"
                if action in ("negative", "ignore", "fragment")
                else "unresolved"
                if review
                and not kw.get("quantity")
                and action in ("add", "plan", "replace")
                else "suggested"
                if review
                else "planned"
                if action == "plan"
                else "confirmed"
            )
            return Proposal(
                action=action,
                phrase=part,
                status=status,
                summary=reason,
                confidence=0.55 if review else 0.95,
                review=review,
                segment_ids=ids,
                evidence=req.evidence,
                **kw,
            )

        if re.search(
            r"grocery|cart\b|calendar|news|laundry|clean the|electricity|homework|doorbell|phone|school|television|shopping|market|bazaar|बाजार|फोन|दरवाजा|call me|buy |bring |shopping list",
            text,
        ):
            return make("ignore", "Household conversation")
        from .quantities import SERVE, usage
        if SERVE.search(text) and (not names or re.search(r"^(?:pour|serve|transfer|plate|निकाल)",text)):
            return make("instruction", "Serving or equipment")
        if usage(text) != "required" or re.search(r"\d+\s*(?:to|से|se|–|-)\s*\d+",text):
            return make("instruction","Review conditional or ranged amount",True)
        if re.search(CHANGE, text) and q:
            name = name or last
            lots = [x for x in ctx["lots"] if x["ingredient"] == name]
            old = next(
                (
                    x
                    for x in reversed(pending)
                    if x["ingredient"] == name and x["action"] == "add"
                ),
                None,
            )
            if old and previous and previous["id"] in old["segment_ids"]:
                return make(
                    "add",
                    "Revised pending measurement",
                    True,
                    ingredient=name,
                    quantity=q,
                    unit=unit,
                    supersedes=old["id"],
                )
            if lots:
                original = lots[-1]["unit"]
                factors = {
                    "kg": ("g", 1000),
                    "g": ("g", 1),
                    "ml": ("ml", 1),
                    "litre": ("ml", 1000),
                    "l": ("ml", 1000),
                }
                if (
                    unit in factors
                    and original in factors
                    and factors[unit][0] == factors[original][0]
                ):
                    q = q * factors[unit][1] / factors[original][1]
                    unit = original
                return make(
                    "correct",
                    "Check the latest matching addition",
                    True,
                    ingredient=name,
                    quantity=q,
                    unit=unit,
                    target=lots[-1]["id"],
                )
            return make(
                "add",
                "No reliable correction target. Check before adding.",
                True,
                ingredient=name,
                quantity=q,
                unit=unit,
            )
        if re.search(
            r"jab tak|ho jaye tab|pakne dena|bhun lo|bhun lena|ધીમ|શેક|રાંધ|ઉકાળ|રંગ|સુધી|મિનિટ",
            text,
        ) and not re.search(r"mat |do not|નહીં", text):
            return make(
                "instruction",
                "Spoken cooking cue",
                ingredient=names[-1] if names else None,
            )
        if re.search(
            r"(katori|katora|chamach|chammach|bowl|spoon|कटोरी|चम्मच|વાટકી|ચમચી).*(?: lo|daalenge|daalo|ડાલ|નાખો| લો)$|daal dena|daalna$|उबालना|ઉમેરો",
            text,
        ) and not re.search(NEGATIVE, text):
            return make(
                "instruction",
                "Spoken direction",
                ingredient=names[-1] if names else None,
            )
        if re.search(
            r"जब तक|होने तक|पकने (?:दें|दे)|नरम हो जाए|until ", text
        ) and not re.search(r"मत |do not|don't", text):
            return make("instruction", "Cooking condition", ingredient=name)
        if re.search(NEGATIVE, text):
            return make("negative", "No ingredient added", ingredient=name)
        if "?" not in part and (
            re.fullmatch(DONE, text)
            or re.fullmatch(
                r"(?:bas,? |बस,? )?(?:hamara |हमारा )?(?:"
                + DISH
                + r") (?:ban gaya|taiyaar hai|taiyar hai|ready hai|is ready|बन गया|तैयार है)",
                text,
            )
        ):
            return make("completion", "Confirm the whole dish is done", True)
        if (
            re.search(r"replace|instead of|ki jagah|की जगह|substitute", text)
            and len(names) == 2
        ):
            a, b = names
            if "instead of" in text or "substitute" in text:
                a, b = b, a
            return make(
                "replace",
                "Review substitution",
                True,
                ingredient=a,
                replacement=b,
                quantity=q,
                unit=unit,
            )
        if (
            name
            and re.search(r"drain|निकाल|nikaal", text)
            and re.search(r"boil|बॉयल|उबाल|पानी|water", text)
        ):
            return make("instruction", "Drain or lift out cooked food", ingredient=name)
        if name and re.search(r"remove|hata|nikaal|हटा|निकाल", text):
            return make(
                "remove",
                "Remove all recorded additions of this ingredient",
                True,
                ingredient=name,
            )
        if re.search(
            r"mix (music|paint|audio)|chop wood|stir up|cook book|roast (him|her)|boil the kettle",
            text,
        ):
            return make("ignore", "Not a recipe step")
        if re.search(
            r"हो जाए|हो जाये|डाल दो|पकाना|मिनट|सेकंड|घंटे|low flame|medium heat|high heat|seconds?\b|hours?\b|धीमी आंच|धीमी आँच|खुशबू|सुगंध|रंग |आंच|minutes?\b|until fragrant|low heat|when .*add|to taste|as required|स्वाद अनुसार|जरूरत के हिसाब",
            text,
        ) and not re.search(ACTUAL, text):
            return make(
                "instruction", "Spoken technique or future direction", ingredient=name
            )
        if re.search(STEP, text) and not re.search(ACTUAL, text):
            if not names and not re.search(
                r"^(?:now |then |please )?(?:" + STEP + r")|until |golden|hone tak",
                text,
            ):
                return make("ignore", "No clear cooking context")
            return make(
                "instruction",
                "Cooking technique or stopping condition",
                ingredient=name,
            )
        if re.search(OBS, text):
            return make("cue", "Spoken observation, no image analysis", ingredient=name)
        actual = bool(re.search(ACTUAL, text))
        plan = bool(re.search(PLAN, text))
        ambiguous = bool(re.search(UNCLEAR, text))
        reference = re.search(r"\b(it|that|more|another|aur|usme|isme)\b|और|इसे", text)
        if not names and (reference or (actual and not q) or ambiguous):
            name = last
        if previous and previous["kind"] == "fragment" and name and not q and single:
            q, unit = amount(previous["text"])
            if q:
                ids.insert(0, previous["id"])
        if name and actual and not ambiguous and not reference:
            plans = [x for x in ctx["plans"] if x["ingredient"] == name]
            if (
                len(plans) == 1
                and name in names
                and (
                    not q
                    or (
                        Decimal(str(plans[0]["quantity"])) == q
                        and plans[0]["unit"] == unit
                    )
                )
            ):
                return make(
                    "confirm",
                    "Matches a pending plan",
                    ingredient=name,
                    target=plans[0]["id"],
                )
        if name and actual and not q and not ambiguous and not reference:
            planned = [
                x for x in pending if x["action"] == "plan" and x["ingredient"] == name
            ]
            if len(planned) == 1:
                return make(
                    "add",
                    "Planned ingredient now added. Supply its amount.",
                    True,
                    ingredient=name,
                    supersedes=planned[0]["id"],
                )
        if not names and not reference and q and not actual and not plan:
            if previous:
                old = [
                    x
                    for x in pending
                    if previous["id"] in x["segment_ids"]
                    and not x["quantity"]
                    and x["ingredient"]
                    and x["action"] in ("add", "plan")
                ]
                if (
                    len(old) == 1
                    and len(text.split()) <= 3
                    and MEASURE.fullmatch(" ".join(NUM.get(w, w) for w in text.split()))
                ):
                    ids.insert(0, previous["id"])
                    return make(
                        old[0]["action"],
                        "Quantity follows an unresolved mention",
                        True,
                        quantity=q,
                        unit=unit,
                        ingredient=old[0]["ingredient"],
                        supersedes=old[0]["id"],
                    )
            if re.fullmatch(
                r"(?:add |another )?[\d.\w]+(?: sau)?\s*(?:kg|gram[s]?|g|ml|litre|kilo|किलो|ग्राम)",
                text,
            ):
                return make("fragment", "Waiting for an ingredient")
        if text.startswith("add ") and not names and not q and not ambiguous:
            return make(
                "add",
                "Unknown ingredient. Check name and amount.",
                True,
                ingredient=text[4:104],
            )
        if (
            name
            and re.search(r"^(?:\d+|three|four|five|teen|chaar|paanch) ", text)
            and not q
        ):
            ambiguous = True
        if not name and not (q or ambiguous or reference or plan or actual):
            return make("ignore", "No supported cooking action")
        if not name and not q and not ambiguous and not actual:
            return make("ignore", "No cooking reference")
        if not (
            q
            or ambiguous
            or plan
            or actual
            or re.search(r"^(?:do |ek |two |one |दो |एक |add )", text)
        ):
            return make("ignore", "Mention only", ingredient=name)
        if not name and q and not reference and not names:
            name = (
                re.sub(
                    r"^(?:i |we )?(?:add(?:ed)? )?.*?(?:grams?|kg|kilo|ml|litre|g) (?:of )?",
                    "",
                    text,
                )[:100]
                or None
            )
        known = len(names) == 1 and (
            names[0] in FOOD.values() or names[0] in ctx.get("catalog_ingredients", [])
        )
        certain = (
            known
            and q
            and not ambiguous
            and not re.search(r"maybe|perhaps|shayad|लगभग|about|around|roughly", text)
            and "?" not in part
        )
        auto = (
            certain
            and (actual or shared or plan)
            and len(ids) == 1
            and len(MEASURE.findall(" ".join(NUM.get(w, w) for w in text.split()))) == 1
        )
        old = next(
            (
                x
                for x in reversed(pending)
                if name
                and x["ingredient"] == name
                and x["action"] in ("add", "plan")
                and not x["quantity"]
            ),
            None,
        )
        return make(
            "plan" if plan else "add",
            "Explicit measurement"
            if auto
            else "Check the ingredient, quantity and intent",
            not auto,
            ingredient=name,
            quantity=q,
            unit=unit,
            supersedes=old["id"]
            if old
            and q
            and not reference
            and not re.search(r"packet|पैकेट|\bpacks?\b", old["phrase"], re.I)
            else None,
        )
