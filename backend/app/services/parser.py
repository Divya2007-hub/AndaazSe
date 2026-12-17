"""Small, deliberately conservative grammar for a single utterance."""
import re
import unicodedata
from decimal import Decimal

GROUPS = {
    "carrots": "carrot carrots gajar gaajar गाजर",
    "sugar": "sugar cheeni chini चीनी शक्कर shakkar",
    "milk": "milk doodh dudh दूध",
    "ghee": "ghee ghi घी",
    "cardamom": "elaichi इलायची cardamom",
    "salt": "salt namak नमक",
    "kg": "kilo kilos kg kilogram kilograms किलो किलोग्राम",
    "g": "gram grams gm g ग्राम",
    "ml": "ml millilitres milliliters मिलीलीटर",
    "litre": "litre liter litres liters l लीटर",
    "tsp": "tsp teaspoon teaspoons",
    "tbsp": "tbsp tablespoon tablespoons",
    "0.5": "aadha adha half आधा आधी",
    "1": "ek one एक", "2": "do two दो", "3": "teen three तीन",
    "4": "four chaar चार", "5": "five paanch पांच पाँच",
    "10": "ten das दस", "20": "twenty bees बीस", "50": "fifty pachas पचास",
    "100": "hundred sau सौ",
}
ALIASES = {v: k for k, values in GROUPS.items() for v in values.split()}
FOODS = set(list(GROUPS)[:6])
DONE = r"(?:hamara |हमारा )?(?:halwa ban gaya|khana (?:taiyar|taiyaar|tayar) hai|हलवा बन गया|खाना तैयार है)|recipe complete|ready to serve|cooking finished|रेसिपी पूरी हो गई"


def parse(text):
    raw = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text.lower())
    raw = " ".join(raw.strip(" ।.,!?").replace(",", " ").split())
    if re.fullmatch(DONE, raw) and "?" not in text:
        return {"kind": "completion"}
    words = [ALIASES.get(w, w) for w in raw.split()]
    line = " ".join(words)
    foods = [w for w in words if w in FOODS]
    if re.search(r"\b(correction|correct|actually|instead|nahi|nahin)\b|नहीं|सुधार", raw):
        return {"kind": "correction"}
    if len(foods) != 1:
        return {"kind": "observation"}
    result = {"ingredient": foods[0], "kind": "unresolved"}
    match = re.search(r"(?<!\S)(\d+(?:\.\d+)?)( 100)?\s*(kg|g|litre|ml|tsp|tbsp)(?!\S)", line)
    if not match or re.search("chutki|pinch|thodi|थोड़ी|चुटकी", raw):
        return result
    value = Decimal(match[1]) * (100 if match[2] else 1)
    if not 0 < value < 100000000 or value.as_tuple().exponent < -6:
        return result
    rest = (line[:match.start()] + " " + line[match.end():]).split()
    if any(w.isdecimal() and w != "2" for w in rest):
        return result
    kind = "proposal"
    if re.search(r"will add|going to add|daalna hai|dalna hai|डालना है|डालेंगे|later", raw):
        kind = "plan"
    elif ("?" not in text and re.fullmatch(
            r"(?:i |we |maine |मैंने )?(?:added (?:of )?\w+|(?:added )?(?:of )?"
            r"(?:carrots|sugar|milk|ghee|cardamom|salt)(?: aur| और)? "
            r"(?:(?:daal|dal) (?:di|diya|diye)|डाल (?:दी|दिया|दिए)|added)(?: hai| है)?)",
            " ".join(rest))):
        kind = "add"
    return dict(result, kind=kind, quantity=str(value), unit=match[3])
