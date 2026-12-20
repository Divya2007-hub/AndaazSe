"""Look up exact food articles. Never fetch a URL supplied by a browser."""

import base64
import hashlib
import html
import io
import json
import logging
import re
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path
from urllib.parse import quote, urlsplit

import httpx
from PIL import Image, ImageOps

from ..services.measures import canonical

LOCKS = [threading.Lock() for _ in range(16)]
LIMIT = threading.BoundedSemaphore(3)
HOST = "upload.wikimedia.org"
AGENT = "AndaazSe/1.0 (https://andaazse.duckdns.org)"
FOOD = re.compile(
    r"food|fruit|vegetable|spice|herb|grain|cereal|pulses|legume|bean|edible|culinary|cook|sauce|plant|cheese|dairy|meat|seafood|beverage|drink|condiment|seed|sweetener|ingredient|produce|nut\b|ice cube|bread|mushroom|pasta|rice|flour|oil\b|yogurt|milk|syrup|noodle|tofu|egg\b|fish\b",
    re.I,
)
DISH = re.compile(
    r"dish|food|cuisine|soup|dessert|salad|stew|beverage|drink|sandwich|bread|curry|cake|pastry|snack|pudding|sauce|porridge|flatbread|dumpling|pasta",
    re.I,
)


def fetch(client, url, params=None, image=False):
    maximum = 2500000 if image else 550000
    with client.stream("GET", url, params=params) as response:
        response.raise_for_status()
        mime = response.headers.get("content-type", "").split(";")[0].lower()
        if mime not in (
            ("image/jpeg", "image/png", "image/webp")
            if image
            else ("application/json",)
        ):
            raise ValueError("Unexpected response type")
        raw = bytearray()
        for block in response.iter_bytes(16384):
            raw.extend(block)
            if len(raw) > maximum:
                raise ValueError("Response too large")
    if not image:
        return json.loads(raw)["query"]["pages"]
    with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
        if (
            Image.MIME.get(im.format) != mime
            or im.width * im.height > 6000000
            or min(im.size) < 90
            or getattr(im, "is_animated", False)
        ):
            raise ValueError("Invalid image")
        im.thumbnail((960, 960))
        out = io.BytesIO()
        ImageOps.exif_transpose(im).convert("RGB").save(out, "WEBP", quality=82)
        return base64.b64encode(out.getvalue()).decode("ascii")


def license_info(info):
    meta = info["extmetadata"]
    tag = meta["LicenseShortName"]["value"]
    if tag in ("CC0", "Public domain"):
        license_url = (
            "https://creativecommons.org/publicdomain/"
            + ("zero" if tag == "CC0" else "mark")
            + "/1.0/"
        )
    else:
        match = re.fullmatch(r"CC (BY(?:-SA)?) (1\.0|2\.0|2\.5|3\.0|4\.0)", tag)
        if not match:
            raise ValueError("Unsupported license")
        license_url = (
            f"https://creativecommons.org/licenses/{match[1].lower()}/{match[2]}/"
        )
        if meta.get("LicenseUrl", {}).get("value", "").replace(
            "http:", "https:"
        ).rstrip("/") != license_url.rstrip("/"):
            raise ValueError("License mismatch")
    author = html.unescape(
        re.sub(
            r"<[^>]*>",
            "",
            meta.get("Attribution", meta.get("Artist", {})).get("value", ""),
        )
    ).strip()
    if tag.startswith("CC BY") and (not author or len(author) > 300):
        raise ValueError("Incomplete attribution")
    return dict(author=author, license=tag, licenseUrl=license_url)


def lookup(client, name, dish):
    titles = [name]
    if not dish and name.endswith("s"):
        titles.append(name[:-3] + "y" if name.endswith("ies") else name[:-1])
    pages = fetch(
        client,
        "https://en.wikipedia.org/w/api.php",
        dict(
            action="query",
            format="json",
            prop="pageimages|extracts|pageprops",
            piprop="name",
            exintro=1,
            explaintext=1,
            exchars=650,
            exlimit=3,
            titles="|".join(x.capitalize() for x in titles),
        ),
    )
    for title in titles:
        page = next((p for p in pages.values() if p["title"].casefold() == title), {})
        if not page.get("pageimage") or "disambiguation" in page.get("pageprops", {}):
            continue
        description = page.get("extract", "")
        if not (DISH if dish else FOOD).search(description):
            continue
        if re.search(
            r"may refer to|television|video game|surname|album|fictional|song by|film directed",
            description,
            re.I,
        ):
            continue
        file = page["pageimage"]
        if not re.search(r"\.(?:jpe?g|png|webp)$", file, re.I) or re.search(
            r"diagram|logo|map of|illustration|drawing|chart|structure", file, re.I
        ):
            continue
        return licensed_image(client, file, dish)
    # Compound dish names often have no dedicated Wikipedia article.
    # Only consider exact photographic filenames, never a fuzzy search hit.
    if dish and len(name.split()) >= 2:
        results = fetch(
            client, "https://commons.wikimedia.org/w/api.php",
            dict(action="query", format="json", generator="search",
                 gsrnamespace=6, gsrlimit=8, gsrsearch='intitle:"' + name + '"'),
        )
        for candidate in results.values():
            file = candidate.get("title", "").removeprefix("File:")
            normalized = re.sub(r"[_ -]+", " ", file.casefold())
            if re.fullmatch(re.escape(name) + r"(?: \d{1,3})?\.(?:jpe?g|webp)", normalized):
                result = licensed_image(client, file, dish)
                if result:
                    return result
    return {}


def licensed_image(client, file, dish):
    result = fetch(
        client,
        "https://commons.wikimedia.org/w/api.php",
        dict(
            action="query",
            format="json",
            titles="File:" + file,
            prop="imageinfo",
            iiprop="extmetadata|url|mime",
            iiurlwidth=960 if dish else 330,
        ),
    )
    info = next(iter(result.values())).get("imageinfo", [{}])[0]
    if info.get("mime") not in ("image/jpeg", "image/png", "image/webp"):
        return {}
    credit = license_info(info)
    url = info.get("thumburl", info["url"])
    parsed = urlsplit(url)
    if (
        parsed.scheme != "https"
        or parsed.netloc not in (HOST, "thumb.wikimedia.org")
        or not parsed.path.startswith("/wikipedia/commons/")
    ):
        raise ValueError("Unexpected image origin")
    return dict(
        **credit,
        source="https://commons.wikimedia.org/wiki/File:" + quote(file, safe=""),
        image=fetch(client, url, image=True),
    )



CATALOG = Path(__file__).resolve().parents[2] / "data" / "food-photos.db"


def bundled(name, dish):
    """Read only the shipped Commons collection, never a user's stored photos."""
    if not 1 <= len(name) <= 120 or not CATALOG.is_file():
        return {}
    term = " ".join(name.casefold().replace("-", " ").split())
    candidates = [term]
    if not dish:
        plain = re.sub(
            r"^(?:(?:fresh|chopped|diced|sliced|grated|finely|ripe|frozen|peeled) )+",
            "", term,
        )
        candidates.extend([plain, canonical(plain)])
    with closing(sqlite3.connect(CATALOG.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        for key in dict.fromkeys(candidates):
            row = db.execute(
                "SELECT credit,webp FROM aliases JOIN pictures USING(photo) "
                "WHERE dish=? AND name=?", (dish, key),
            ).fetchone()
            if row:
                return dict(json.loads(row[0]), image=base64.b64encode(row[1]).decode("ascii"))
    return {}


def resolve(path, name, dish):
    photo = bundled(name, dish)
    if photo:
        return photo
    name = " ".join(name.casefold().split())
    if not dish:
        name = canonical(name)
    if dish and re.search(
        r"['0-9]|\b(my|family|dadi|nani|grandma|personal|special|homemade)\b", name
    ):
        return {}
    if not re.fullmatch(r"[a-z][a-z '-]{1,59}", name):
        return {}
    key = hashlib.sha256(f"{dish}:{name}".encode()).hexdigest()
    cache = Path(path).parent / "food-images.db"
    with LOCKS[int(key[0], 16)], closing(sqlite3.connect(cache)) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS pictures(key TEXT PRIMARY KEY,expires REAL,data TEXT)"
        )
        row = db.execute(
            "SELECT data FROM pictures WHERE key=? AND expires>?", (key, time.time())
        ).fetchone()
        if row:
            return json.loads(row[0])
        with LIMIT:
            try:
                with httpx.Client(
                    headers={"User-Agent": AGENT}, timeout=6, follow_redirects=False
                ) as client:
                    data = lookup(client, name, dish)
                ttl = 7 * 86400 if data else 12 * 3600
            except (
                ValueError,
                AttributeError,
                KeyError,
                IndexError,
                TypeError,
                StopIteration,
                httpx.HTTPError,
                OSError,
                Image.DecompressionBombError,
            ):
                logging.getLogger(__name__).info("No verified food photo available")
                data, ttl = {}, 600
        with db:
            db.execute(
                "INSERT OR REPLACE INTO pictures VALUES(?,?,?)",
                (key, time.time() + ttl, json.dumps(data)),
            )
            db.execute(
                "DELETE FROM pictures WHERE key IN (SELECT key FROM pictures ORDER BY expires DESC LIMIT -1 OFFSET 512)"
            )
        return data
