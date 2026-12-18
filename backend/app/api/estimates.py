import sqlite3
from contextlib import closing
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from ..database.references import SQLiteCatalog
from ..services.measures import canonical


class Settings(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    profile: str = Field("", max_length=80)
    variant: str = Field("standard", max_length=80)
    method: str = Field("", max_length=80)
    region: str = Field("", max_length=80)
    servings: int | None = Field(None, gt=0, le=1000)


class Profile(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)


class Remember(BaseModel):
    confirmed: Literal[True]
    event: UUID
    dish: str = Field(min_length=1, max_length=120)


class Direction(BaseModel):
    ingredient:str=Field(min_length=1,max_length=80)
    quantity:Decimal=Field(gt=0,le=1000000,decimal_places=6)
    unit:Literal["g","kg","ml","litre","bowl","spoon","glass","packet","sachet","tsp","tbsp","piece","cup","pinch","handful"]
    confirmed:Literal[True]

class Taste(BaseModel):
    ingredient: str = Field(min_length=1, max_length=80)
    percent: int = Field(ge=0, le=300)
    confirmed: Literal[True]


class Dish(BaseModel):
    name: str = Field(min_length=1, max_length=100, pattern=r"^[\w ,.’'&():/-]+$")
    discover: bool = False


class Calibration(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    ingredient: str = Field(min_length=1, max_length=80)
    measure: Literal["bowl", "spoon", "pinch", "handful", "piece","glass","cup","tsp","tbsp"]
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
            if body.profile:
                db.execute("INSERT OR IGNORE INTO profiles VALUES(?)", (body.profile,))
        return await broadcast(sid, read(sid))

    @router.get("/profiles")
    def profiles():
        with closing(sqlite3.connect(path)) as db:
            return [r[0] for r in db.execute("SELECT name FROM profiles ORDER BY name")]

    @router.post("/profiles")
    def create_profile(body: Profile):
        with closing(sqlite3.connect(path)) as db, db:
            if not db.execute(
                "INSERT OR IGNORE INTO profiles VALUES(?)", (body.name,)
            ).rowcount:
                raise HTTPException(409, "Profile already exists")
        return profiles()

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

    @router.delete("/sessions/{sid}/profile")
    @router.patch("/sessions/{sid}/profile")
    async def modify(request: Request, sid: UUID, body: Profile | None = None):
        name = profile(sid)
        if request.method == "PATCH" and not body:
            raise HTTPException(422, "Name required")
        new = body.name if request.method == "PATCH" else ""
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if (
                new
                and db.execute("SELECT 1 FROM profiles WHERE name=?", (new,)).fetchone()
            ):
                raise HTTPException(409, "Choose a new profile name")
            for table, col in (
                ("profiles", "name"),
                ("preferences", "profile"),
                ("adjustments", "profile"),
                ("calibrations", "profile"),
            ):
                if new:
                    db.execute(f"UPDATE {table} SET {col}=? WHERE {col}=?", (new, name))
                else:
                    db.execute(f"DELETE FROM {table} WHERE {col}=?", (name,))
            db.execute(
                "UPDATE estimate_settings SET data=json_set(data,'$.profile',?) WHERE json_extract(data,'$.profile')=?",
                (new, name),
            )
        return await broadcast(sid, read(sid))

    @router.post("/sessions/{sid}/remember")
    async def remember(sid: UUID, body: Remember):
        name = profile(sid)
        state = read(sid)
        active = []
        for e in state["history"]:
            if e["action"] == "undo":
                active.pop()
            else:
                active.append(e)
        correction = next(
            (
                e
                for e in active
                if e["id"] == str(body.event) and e["action"] == "correct"
            ),
            None,
        )
        lot = next(
            (
                x
                for x in state["lots"]
                if correction and x["id"] == correction["target"]
            ),
            None,
        )
        if (
            not lot
            or lot["estimated"]
            or correction["estimated"]
            or lot["quantity"] != correction["quantity"]
        ):
            raise HTTPException(422, "Choose an active confirmed correction")
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO preferences VALUES(?,?,?,?,?,?)",
                (
                    name,
                    body.dish.strip(),
                    lot["ingredient"],
                    lot["quantity"],
                    lot["unit"],
                    str(body.event),
                ),
            )
        return await broadcast(sid, read(sid))

    @router.put("/sessions/{sid}/directions/{key}")
    async def edit_direction(sid:UUID,key:UUID,body:Direction):
        if not any(x["id"]==str(key) and x["scope"]=="direction" for x in read(sid)["estimation"]["variables"]):
            raise HTTPException(404,"Unknown direction")
        with closing(sqlite3.connect(path)) as db,db:
            db.execute("INSERT OR REPLACE INTO direction_edits VALUES(?,?,?)",(str(sid),str(key),body.model_dump_json(exclude={"confirmed"})))
        return await broadcast(sid,read(sid))

    @router.put("/sessions/{sid}/taste")
    async def taste(sid: UUID, body: Taste):
        name = profile(sid)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO adjustments VALUES(?,?,?)",
                (name, canonical(body.ingredient), body.percent),
            )
        return await broadcast(sid, read(sid))

    @router.put("/sessions/{sid}/dish")
    async def identify(sid: UUID, body: Dish):
        import asyncio

        from ..agents.reference_tools import discover

        current = read(sid)
        if current["complete"]:
            raise HTTPException(409, "Session complete")
        dish = body.name.strip()
        if not dish:
            raise HTTPException(422, "Name required")
        with closing(sqlite3.connect(path)) as db:
            local = [
                r
                for r in SQLiteCatalog(db).all()
                if dish.casefold() in [n.casefold() for n in [r.dish, *r.aliases]]
                and r.validation == "validated"
                and r.variant
                == current["estimation"]["settings"].get("variant", "standard")
            ]
        records = (
            await asyncio.to_thread(discover, dish)
            if body.discover and len(local) < 2
            else []
        )
        with closing(sqlite3.connect(path)) as db, db:
            if read(sid, persist=False)["complete"]:
                raise HTTPException(409, "Session complete")
            db.executemany(
                "INSERT OR IGNORE INTO reference_recipes VALUES(?,?)",
                [(r.id, r.model_dump_json()) for r in records],
            )
            db.execute("INSERT OR REPLACE INTO dishes VALUES(?,?)", (str(sid), dish))
        return await broadcast(sid, read(sid))

    return router
