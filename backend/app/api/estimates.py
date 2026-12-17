import sqlite3
from contextlib import closing
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..database.references import SQLiteCatalog
from ..services.measures import canonical


class Settings(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    profile: str = Field("", max_length=80)
    region: str = Field("", max_length=80)
    servings: int | None = Field(None, gt=0, le=1000)


class Calibration(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    ingredient: str = Field(min_length=1, max_length=80)
    measure: Literal["bowl", "spoon", "pinch", "handful", "piece"]
    quantity: Decimal = Field(gt=0, le=10000, decimal_places=3)
    unit: Literal["g", "ml"]
    confirmed: Literal[True]


def estimates(path, read, broadcast):
    router = APIRouter()

    @router.get("/references")
    def catalog():
        with closing(sqlite3.connect(path)) as db:
            return SQLiteCatalog(db).all()

    @router.put("/sessions/{sid}/settings")
    async def settings(sid: UUID, body: Settings):
        read(sid)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO estimate_settings VALUES(?,?)",
                (str(sid), body.model_dump_json()),
            )
        return await broadcast(sid, read(sid))

    def profile(sid):
        name = read(sid)["estimation"]["settings"].get("profile")
        if not name:
            raise HTTPException(422, "Choose a cooking profile first")
        return name

    @router.put("/sessions/{sid}/calibrations")
    async def save(sid: UUID, body: Calibration):
        name = profile(sid)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                """INSERT INTO calibrations VALUES(?,?,?,?,?,?)
            ON CONFLICT(profile,ingredient,measure) DO UPDATE SET
            quantity=excluded.quantity,unit=excluded.unit""",
                (
                    str(uuid4()),
                    name,
                    canonical(body.ingredient),
                    body.measure,
                    str(body.quantity),
                    body.unit,
                ),
            )
        return await broadcast(sid, read(sid))

    @router.delete("/sessions/{sid}/calibrations/{key}")
    async def delete(sid: UUID, key: UUID):
        name = profile(sid)
        with closing(sqlite3.connect(path)) as db, db:
            if not db.execute(
                "DELETE FROM calibrations WHERE profile=? AND id=?", (name, str(key))
            ).rowcount:
                raise HTTPException(404, "Unknown measurement")
        return await broadcast(sid, read(sid))

    return router
