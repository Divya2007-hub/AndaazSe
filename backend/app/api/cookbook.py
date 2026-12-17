import json
import sqlite3
from contextlib import contextmanager
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class Details(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=120)
    family: str = Field(default="", max_length=80)
    category: str = Field(min_length=1, max_length=50)
    tips: str = Field(default="", max_length=3000)
    version: int
    explanations: bool = False


class Favorite(BaseModel):
    favorite: bool


def cookbook(path, read):
    router = APIRouter(prefix="/recipes")

    @contextmanager
    def connection():
        db = sqlite3.connect(path)
        try:
            with db:
                yield db
        finally:
            db.close()

    with connection() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS recipes(
            id TEXT PRIMARY KEY, data TEXT NOT NULL, favorite INTEGER DEFAULT 0)""")

    def unpack(row):
        if row is None:
            raise HTTPException(404, "Recipe not found")
        return {**json.loads(row[0]), "favorite": bool(row[1])}

    @router.get("")
    def listing():
        with connection() as db:
            return [
                unpack(row)
                for row in db.execute(
                    "SELECT data,favorite FROM recipes ORDER BY rowid DESC"
                )
            ]

    @router.get("/{sid}")
    def get(sid: UUID):
        with connection() as db:
            return unpack(
                db.execute(
                    "SELECT data,favorite FROM recipes WHERE id=?", (str(sid),)
                ).fetchone()
            )

    @router.put("/{sid}")
    def save(sid: UUID, details: Details):
        with connection() as db:
            db.execute("BEGIN IMMEDIATE")
            state = read(sid, persist=False)
            if not state["complete"] or len(state["history"]) != details.version:
                raise HTTPException(
                    409, "Complete and review the current version first"
                )
            if state["context"]["pending"]:
                raise HTTPException(409, "Review pending proposals before saving")
            if not state["ingredients"] and not state["estimation"]["unknown"]:
                raise HTTPException(422, "Add an ingredient before saving")
            state["estimation"].pop("profile", None)
            state["estimation"].pop("settings", None)
            payload = json.dumps({**details.model_dump(), **state})
            db.execute(
                """INSERT INTO recipes(id,data) VALUES (?,?)
                       ON CONFLICT(id) DO UPDATE SET data=excluded.data""",
                (str(sid), payload),
            )
        return get(sid)

    @router.patch("/{sid}")
    def favorite(sid: UUID, body: Favorite):
        with connection() as db:
            db.execute(
                "UPDATE recipes SET favorite=? WHERE id=?", (body.favorite, str(sid))
            )
        return get(sid)

    @router.delete("/{sid}")
    def delete(sid: UUID):
        with connection() as db:
            if not db.execute("DELETE FROM recipes WHERE id=?", (str(sid),)).rowcount:
                raise HTTPException(404, "Recipe not found")
        return {"deleted": True}

    return router
