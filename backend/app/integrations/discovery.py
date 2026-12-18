"""Only fixed public dataset endpoints. No user-controlled network targets."""

import hashlib
import json
import re
import threading
import time
import unicodedata
from datetime import date
from fractions import Fraction
from typing import Protocol
from urllib.parse import urlsplit

import httpx

from ..database.references import Reference
from ..services.measures import canonical, normalize

FEED = "https://raw.githubusercontent.com/micahcochran/json-cookbook/master/cookbook-100.json"
HOSTS = {
    "www.myplate.gov",
    "healthyeating.nhlbi.nih.gov",
    "medlineplus.gov",
    "www.crumbblog.com",
    "bevvy.co",
    "histaminefriendlykitchen.com",
    "www.midgetmomma.com",
}


class Provider(Protocol):
    def search(self, dish: str) -> list[Reference]: ...


def enrich(row):
    row["normalized"] = {}
    for name, m in row["ingredients"].items():
        x = (
            (m["quantity"], m["quantity"], "piece", "Original count")
            if m["unit"] == "piece"
            else normalize(name, m["quantity"], m["unit"])
        )
        if x:
            row["normalized"][name] = dict(
                low=str(x[0]), high=str(x[1]), unit=x[2], basis=x[3]
            )
    row["validation"] = "validated"
    row["retrieved"] = date.today().isoformat()
    return Reference.model_validate(row)


def parse(line, drink):
    text = re.sub(r"(?<=\d)(?=[¼½¾⅓⅔⅛⅜⅝⅞])", " ", line.strip().lower())
    text = unicodedata.normalize("NFKC", text).replace("⁄", "/")
    counted = re.fullmatch(
        r"(\d+) (?:large |small |medium )?(apples?|carrots?|eggs?|bananas?|cucumbers?|oranges?|potatoes|new potatoes|tomatoes|onions?|chicken breasts?|red apples)(?: \(.*\))?",
        text,
    )
    if counted and int(counted[1]):
        return canonical(counted[2]), dict(quantity=counted[1], unit="piece")
    m = re.fullmatch(
        r"(\d+(?:\.\d+|/\d+| \d+/\d+)?)\s*(cups?|c|tablespoons?|teaspoons?|tbsp|tsp|pounds?|lbs?|ounces?|oz|grams?|g|kg|ml|litre)\.?\s+(.+)",
        text,
    )
    if not m:
        return
    q, u, n = m.groups()
    q = sum(Fraction(v) for v in q.split())
    u = u.rstrip("s")
    if u in ("oz", "ounce", "lb", "pound"):
        q *= (
            Fraction("29.57353" if drink else "28.349523")
            if u in ("oz", "ounce")
            else Fraction("453.59237")
        )
        u = "ml" if drink else "g"
    u = {"c": "cup", "tablespoon": "tbsp", "teaspoon": "tsp", "gram": "g"}.get(u, u)
    n = n.replace("boneless, skinless chicken", "boneless skinless chicken").replace(
        "bags frozen", "frozen"
    )
    n = re.split(r"[,(*;]", n)[0].strip()
    if not re.fullmatch(r"[a-z][a-z '-]{1,55}", n) or " or " in n or not q:
        return
    if n in {"halved", "boneless", "chopped", "diced", "fresh", "sliced"}:
        return
    return canonical(n), dict(quantity=str(round(float(q), 6)), unit=u)


def decode(rows):
    for raw in rows:
        try:
            url = raw["url"]
            host = urlsplit(url).hostname
            dish = raw["name"].strip()
            if (
                host not in HOSTS
                or not url.startswith("https://" + host + "/")
                or not re.fullmatch(r"[\w ,.’'&():/-]{2,100}", dish)
            ):
                continue
            license_url = raw.get("license", "")
            if not license_url.startswith(
                (
                    "https://creativecommons.org/licenses/",
                    "https://www.usda.gov/",
                    "https://www.nhlbi.nih.gov/",
                    "https://www.nlm.nih.gov/",
                )
            ):
                continue
            items = {}
            original = {}
            for line in raw["recipeIngredient"][:60]:
                if len(line) > 160 or re.search("[<>\\x00-\\x1f]", line):
                    continue
                entry = parse(line, host == "bevvy.co")
                if not entry:
                    continue
                n, value = entry
                if n in original:
                    items.pop(n, None)
                    continue
                items[n] = value
                original[n] = line
            if len(items) < 2:
                continue

            def score(n):
                words = {w.rstrip("s") for w in dish.lower().split()}
                m = items[n]
                amount = float(m["quantity"]) * {
                    "cup": 240,
                    "piece": 80,
                    "tbsp": 15,
                    "tsp": 5,
                }.get(m["unit"], 1)
                return (
                    any(w.rstrip("s") in words for w in n.split() if len(w) > 3),
                    m["unit"] not in ("tsp", "tbsp"),
                    amount,
                )

            main = max(items, key=score)
            serves = re.match(r"\d+", str(raw.get("recipeYield", "")).strip("['"))
            cuisine = raw.get("recipeCuisine") or "Unspecified"
            yield enrich(
                dict(
                    id="jc-" + hashlib.sha256(url.encode()).hexdigest()[:20],
                    dish=dish,
                    aliases=[],
                    cuisine=", ".join(cuisine)
                    if isinstance(cuisine, list)
                    else cuisine,
                    region="",
                    method="unspecified",
                    servings=int(serves[0]) if serves else None,
                    main=main,
                    ingredients=items,
                    original={n: original[n] for n in items},
                    source=host,
                    url=url,
                    license=raw["license"],
                    provenance="published",
                    quality="0.65",
                    notes="Micah Cochran JSON Cookbook. Selected measurements, inferred anchor. US oz by mass except beverages by volume. Review before use.",
                )
            )
        except (ValueError, TypeError, KeyError, ArithmeticError, AttributeError):
            continue


class CookbookFeed:
    lock = threading.Lock()
    cached = []
    expires = 0
    retry = 0

    def search(self, dish):
        with self.lock:
            now = time.monotonic()
            if now >= self.expires and now >= self.retry:
                self.retry = now + 300
                try:
                    with httpx.stream(
                        "GET",
                        FEED,
                        follow_redirects=False,
                        trust_env=False,
                        timeout=6,
                        headers={"Accept-Encoding": "identity"},
                    ) as response:
                        response.raise_for_status()
                        if (
                            response.headers.get("content-encoding", "identity")
                            != "identity"
                        ):
                            raise ValueError()
                        body = bytearray()
                        for chunk in response.iter_bytes(16384):
                            body.extend(chunk)
                            if len(body) > 600000 or time.monotonic() - now > 10:
                                raise ValueError()
                    rows = json.loads(body)
                    if not isinstance(rows, list) or len(rows) > 1000:
                        raise ValueError()
                    fresh = list(decode(rows))
                    if fresh:
                        self.cached = fresh
                        self.expires = now + 86400
                except (httpx.HTTPError, ValueError, RecursionError):
                    pass
            return [r for r in self.cached if dish.casefold() == r.dish.casefold()]


feed = CookbookFeed()
