"""Opt-in cookbook snapshots. Only publication data is visible to visitors."""
import hashlib
import json
import sqlite3
import time
from contextlib import closing
from typing import Literal
from uuid import UUID, uuid4

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field


class Book(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str = Field(min_length=1, max_length=48)
    author: str = Field(min_length=1, max_length=32)
    cover: Literal["paneer-butter-masala", "halwa", "chai", "dal", "chaat", "poha", "feast", "royal-thali", "mango-season", "cocoa-studio"]
    color: Literal["clay", "olive", "berry", "ink", "saffron", "rose"]
    selected: list[UUID] = Field(max_length=500)


def snapshot(recipe, key):
    # Never serialize a session, transcript, recording, storage key or private photo.
    result = {k: recipe[k] for k in (
        "title", "category", "cuisine", "servings", "duration", "prep_time",
        "preparation", "tips", "method_notes"
    ) if k in recipe}
    method = (recipe.get("reconciliation") or {}).get("method", [])
    result["instructions"] = [step["text"] for step in method] or recipe.get("instructions", [])
    items = (recipe["estimation"].get("batch") or {}).get("items") or recipe["ingredients"]
    fields = ("ingredient", "quantity", "upper", "unit", "estimated", "role", "decision", "category")
    rows = [{k: item[k] for k in fields if k in item} for item in items]
    return dict(result, session_id=key, family="", ingredients=[],
                estimation=dict(batch=dict(items=rows, optional=[]), unknown=[]))


def measures(connection, titles):
    """At most one public snapshot per book. Never load private workspaces."""
    marks = ",".join("?" for _ in titles)
    with connection() as db:
        rows = db.execute(f"""
            SELECT json_extract(recipe, '$.estimation.batch.items')
            FROM publications WHERE rowid IN (
                SELECT max(rowid) FROM publications
                WHERE lower(trim(json_extract(recipe, '$.title'))) IN ({marks})
                GROUP BY slug
            ) ORDER BY rowid DESC LIMIT 100
        """, tuple(titles)).fetchall()
    return [json.loads(raw) for raw, in rows if raw]


def install(app, connection, directory, owner):
    with connection() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS books (
          owner TEXT PRIMARY KEY, slug TEXT UNIQUE, design TEXT, updated INTEGER);
        CREATE TABLE IF NOT EXISTS publications (
          slug TEXT, source TEXT, id TEXT UNIQUE, recipe TEXT, PRIMARY KEY(slug,source));
        CREATE INDEX IF NOT EXISTS publication_dish
          ON publications(lower(trim(json_extract(recipe, '$.title'))));
        CREATE TABLE IF NOT EXISTS recipe_hearts (
          recipe TEXT, reader TEXT, PRIMARY KEY(recipe, reader));
        CREATE INDEX IF NOT EXISTS hearts_by_reader ON recipe_hearts(reader);
        CREATE TABLE IF NOT EXISTS readership (
          id TEXT, visitor TEXT, seen INTEGER, PRIMARY KEY(id, visitor));
        """)

    def account(request):
        user = owner(request.state.token)
        if not user:
            raise HTTPException(401, "Sign in to edit your book")
        return user[0]

    def settings(db, uid):
        row = db.execute("SELECT slug,design FROM books WHERE owner=?", (uid,)).fetchone()
        if not row:
            return None
        slug, design = row
        selected = [x[0] for x in db.execute("SELECT source FROM publications WHERE slug=?", (slug,))]
        return dict(json.loads(design), slug=slug, selected=selected)

    @app.get("/library/food-image")
    def food_image(name: str, dish: bool = False):
        from ..integrations.food_images import bundled
        return bundled(name, dish)

    @app.get("/library/profile")
    def profile(request: Request):
        uid = account(request)
        with connection() as db:
            top = [
                dict(id=sid, title=json.loads(recipe)["title"], count=count)
                for sid, recipe, count in db.execute("""
                    SELECT p.source,p.recipe,count(*) AS n
                    FROM publications p JOIN books b USING(slug)
                    JOIN recipe_hearts h ON h.recipe=p.id
                    WHERE b.owner=? AND h.reader!=b.owner
                    GROUP BY p.id ORDER BY n DESC,p.rowid ASC
                """, (uid,))
            ]
            favorites = [
                dict(id=key, slug=slug, title=json.loads(recipe)["title"],
                     author=json.loads(design)["author"])
                for key, slug, recipe, design in db.execute("""
                    SELECT p.id,p.slug,p.recipe,b.design FROM recipe_hearts h
                    JOIN publications p ON h.recipe=p.id JOIN books b USING(slug)
                    WHERE h.reader=? ORDER BY h.rowid DESC
                """, (uid,))
            ]
            return dict(top=top, favorites=favorites)

    @app.api_route("/library/favorite/{key}", methods=["GET", "PUT", "DELETE"])
    def favorite(key: str, request: Request):
        user = owner(request.state.token)
        uid = user[0] if user else None
        with connection() as db, db:
            if request.method != "GET":
                if not uid:
                    raise HTTPException(401, "Sign in to save favorites")
                db.execute("BEGIN IMMEDIATE")
            row = db.execute("""SELECT b.owner FROM publications p
                JOIN books b USING(slug) WHERE p.id=?""", (key,)).fetchone()
            if not row:
                raise HTTPException(404, "Recipe no longer public")
            if request.method != "GET" and row[0] == uid:
                raise HTTPException(403, "Use your family cookbook for your own recipes")
            if request.method == "PUT":
                db.execute("INSERT OR IGNORE INTO recipe_hearts VALUES(?,?)", (key, uid))
            elif request.method == "DELETE":
                db.execute("DELETE FROM recipe_hearts WHERE recipe=? AND reader=?", (key, uid))
            count, saved = db.execute(
                "SELECT count(*),max(reader=?) FROM recipe_hearts WHERE recipe=?", (uid, key)
            ).fetchone()
            return dict(count=count, saved=bool(saved), mine=row[0] == uid, signed_in=bool(uid))

    @app.get("/library/mine")
    def mine(request: Request):
        uid = account(request)
        with connection() as db:
            return settings(db, uid)

    @app.put("/library/mine")
    def save(request: Request, book: Book, design_only: bool = False):
        uid = account(request)
        selected = list(dict.fromkeys(map(str, book.selected)))
        with connection() as db, db:
            db.execute("BEGIN IMMEDIATE")
            current = settings(db, uid)
            slug = current["slug"] if current else uuid4().hex
            design = book.model_dump_json(exclude={"selected"})
            db.execute("INSERT OR REPLACE INTO books VALUES(?,?,?,?)", (uid, slug, design, time.time()))
            if design_only:
                return settings(db, uid)
            old = dict(db.execute("SELECT source,id FROM publications WHERE slug=?", (slug,)))
            for sid, key in old.items():
                if sid not in selected:
                    db.execute("DELETE FROM readership WHERE id=?", (key,))
                    db.execute("DELETE FROM recipe_hearts WHERE recipe=?", (key,))
                    db.execute("DELETE FROM publications WHERE id=?", (key,))
            if selected:
                path = directory / (uid + ".sqlite")
                if not path.exists():
                    raise HTTPException(404, "Recipe not found")
                with closing(sqlite3.connect(path)) as kitchen:
                    order = {row[0]: n for n, row in enumerate(kitchen.execute("SELECT id FROM recipes ORDER BY rowid"))}
                    for sid in sorted(selected, key=lambda key: order.get(key, -1)):
                        row = kitchen.execute("SELECT data FROM recipes WHERE id=?", (sid,)).fetchone()
                        if not row:
                            raise HTTPException(404, "Recipe not found")
                        key = old.get(sid) or uuid4().hex
                        data = snapshot(json.loads(row[0]), key)
                        db.execute("INSERT OR REPLACE INTO publications VALUES(?,?,?,?)",
                                   (slug, sid, key, json.dumps(data)))
            return settings(db, uid)

    @app.get("/library/featured")
    def featured():
        # Home needs only the jackets of the three most recent public books.
        with connection() as db:
            rows = db.execute("""
                SELECT slug,design FROM books b
                WHERE EXISTS (SELECT 1 FROM publications p WHERE p.slug=b.slug)
                ORDER BY updated DESC LIMIT 3
            """)
            return [dict(json.loads(design), slug=slug) for slug, design in rows]

    @app.get("/library")
    def catalog(request: Request):
        user = owner(request.state.token)
        with connection() as db:
            books = {}
            for slug, uid, design, key, data, count in db.execute("""
                SELECT b.slug,b.owner,b.design,p.id,p.recipe,COALESCE(r.total,0)
                FROM books b JOIN publications p ON b.slug=p.slug
                LEFT JOIN (SELECT id,count(*) total FROM readership WHERE seen>=? GROUP BY id) r
                ON p.id=r.id ORDER BY b.updated DESC,p.rowid
            """, (time.time() - 7 * 86400,)):
                if slug not in books:
                    books[slug] = dict(json.loads(design), slug=slug,
                                       mine=bool(user and user[0] == uid), recipes=[])
                recipe = json.loads(data)
                books[slug]["recipes"].append(dict(
                    session_id=key, title=recipe["title"], category=recipe.get("category",""),
                    cuisine=recipe.get("cuisine",""), reads=count,
                    ingredients=[i["ingredient"] for i in recipe["estimation"]["batch"]["items"]]))
            return list(books.values())

    @app.get("/library/book/{slug}")
    def read(slug: str):
        with connection() as db:
            rows = db.execute("""SELECT b.design,p.recipe FROM publications p
                JOIN books b ON b.slug=p.slug WHERE p.slug=? ORDER BY p.rowid""", (slug,)).fetchall()
            if not rows:
                raise HTTPException(404, "This book is no longer public.")
            return dict(json.loads(rows[0][0]), slug=slug, recipes=[json.loads(r[1]) for r in rows])

    @app.post("/library/open/{key}")
    def opened(key: str, request: Request):
        user = owner(request.state.token)
        visitor = user[0] if user else request.headers.get("x-reader")
        if not visitor or len(visitor) > 64:
            return {"ok": False}
        with connection() as db, db:
            row = db.execute("""SELECT owner FROM publications JOIN books USING(slug)
                              WHERE publications.id=?""", (key,)).fetchone()
            if row and row[0] != visitor:
                db.execute("DELETE FROM readership WHERE seen<?", (time.time()-7*86400,))
                db.execute("INSERT OR REPLACE INTO readership VALUES(?,?,?)",
                           (key, hashlib.sha256((key+visitor).encode()).hexdigest(), time.time()))
        return {"ok": True}
