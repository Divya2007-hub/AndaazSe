import re
from decimal import Decimal as D

from .language import FOOD, NUM, clean

VOLUME = {"ml": 1, "l": 1000, "litre": 1000, "cup": 240, "tbsp": 15, "tsp": 5}
# King Arthur Baking ingredient weight chart, granulated sugar. US kitchen cup convention.
DENSITY = {
    "sugar": D(198) / 240,
    "all-purpose flour": D(120) / 240,
    "whole almonds": D(142) / 240,
}
CARROT = "Canadian Nutrient File · raw carrot, small to large"
STANDARD = "Kitchen convention · 240 ml cup / 15 ml tbsp / 5 ml tsp"
MEASURES = {
    "packet": "packet packets pack packs पैकेट पैकेट्स",
    "glass": "glass glasses गिलास ग्लास गिलासों गिलासे gilas glassful",
    "bowl": "વાટકી katora katori katoris bowl bowls कटोरा कटोरी कटोरियां कटोरियाँ बाउल",
    "spoon": "ચમચી spoon spoons chamach chammach chamcha चम्मच चमच चम्मचे स्पून",
    "pinch": "pinch chutki चुटकी",
    "handful": "handful mutthi मुट्ठी",
    "cup": "cup cups कप",
    "tbsp": "tablespoon tablespoons tbsp",
    "tsp": "teaspoon teaspoons tsp",
}


def canonical(name):
    value = name.strip().casefold().removeprefix("the ").strip()
    return {
        "atta": "wheat flour",
        "besan": "gram flour",
        "arhar dal": "toor dal",
        "tuvar dal": "toor dal",
        "tea leaves": "tea",
        "flattened rice": "poha",
        "apple": "apples",
        "strawberries": "strawberry",
        "स्ट्रॉबेरी": "strawberry",
        "bananas": "banana",
        "केला": "banana",
        "केले": "banana",
    }.get(value, FOOD.get(value, value))


def normalize(name, q, unit, profile=()):
    q = D(str(q))
    name = canonical(name)
    for pref in profile:
        if unit == pref["measure"] and name == pref["ingredient"]:
            value = D(pref["quantity"]) * q
            if pref["unit"] == "ml" and name in DENSITY:
                mass = value * DENSITY[name]
                return (
                    mass,
                    mass,
                    "g",
                    "Personal calibration · King Arthur density " + pref["id"],
                )
            return value, value, pref["unit"], "Personal calibration " + pref["id"]
    if unit in ("g", "kg"):
        v = q * (1000 if unit == "kg" else 1)
        return v, v, "g", "Metric mass"
    if unit in VOLUME:
        v = q * VOLUME[unit]
        if name in DENSITY:
            return (
                v * DENSITY[name],
                v * DENSITY[name],
                "g",
                STANDARD + " · King Arthur chart: " + name,
            )
        return (
            v,
            v,
            "ml",
            STANDARD if unit in ("cup", "tsp", "tbsp") else "Metric volume",
        )
    if unit == "piece" and name == "carrots":
        return 50 * q, 72 * q, "g", CARROT
    if unit == "piece":
        return q, q, "piece", "Count only"
    return None


def physical(item, profile):
    words = clean(item["phrase"]).replace("half a ", "half ").split()
    name = item["ingredient"]
    for idx, word in enumerate(words):
        measure = next((k for k, v in MEASURES.items() if word in v.split()), None)
        if not measure and canonical(word) == name:
            measure = "piece"
        if not measure:
            continue
        raw = words[idx - 1] if idx else ""
        count = NUM.get(raw, raw)
        if count in ("a", "an"):
            count = "1"
        if not re.fullmatch(r"\d{1,4}(?:\.\d{1,3})?", count) or D(count) <= 0:
            continue
        value = normalize(name, count, measure, profile)
        if value and value[2] != "piece":
            return value
    return None
