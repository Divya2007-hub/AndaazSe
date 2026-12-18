"""Validated local reference catalog. Run as a module to import another JSON array."""

from functools import lru_cache
import os
import sqlite3
import sys
from decimal import Decimal
from pathlib import Path
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, TypeAdapter, model_validator

DATA = Path(__file__).resolve().parents[2] / "data" / "references.json"


class Amount(BaseModel):
    quantity: Decimal = Field(gt=0, le=10000000, decimal_places=6)
    unit: Literal[
        "kg",
        "g",
        "ml",
        "litre",
        "l",
        "tsp",
        "tbsp",
        "cup",
        "piece",
        "bowl",
        "handful",
        "pinch",
    ]


class Reference(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    dish: str = Field(min_length=1)
    aliases: list[str]
    region: str
    method: str
    servings: int | None = Field(gt=0)
    main: str
    ingredients: dict[str, Amount] = Field(min_length=2)
    source: str = Field(min_length=1)
    url: HttpUrl | None
    provenance: Literal["published", "fixture"]
    quality: Decimal = Field(gt=0, le=1)
    preparation_steps:list[str]=Field(default_factory=list)
    duration_minutes:int|None=Field(default=None,gt=0)
    cooking_cues:list[str]=Field(default_factory=list)
    notes: str
    cuisine: str = "Indian"
    variant: str = "standard"
    secondary: list[str] = Field(default_factory=list)
    original: dict[str, str] = Field(default_factory=dict)
    normalized: dict = Field(default_factory=dict)
    retrieved: str = "unknown"
    license: str = "Factual measurement subset only"
    validation: Literal["validated", "unverified"] = "unverified"
    assumptions: str = (
        "240 ml cup, 15 ml tbsp, 5 ml tsp. Density conversions only where documented."
    )
    method_group: str = "unspecified"
    # Optional matching constraints for technique-specific measurements.
    requires: list[str] = Field(default_factory=list)
    conflicts: list[str] = Field(default_factory=list)
    stage_for: list[str] = Field(default_factory=list)
    cooking_liquid: str | None = None
    liquid_note: str = ""
    display_units: dict[str, Literal["sachet","tbsp"]] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_reference(self):
        if self.main not in self.ingredients or (
            self.provenance == "published" and not self.url
        ):
            raise ValueError("Missing scale ingredient or published URL")
        return self


class Catalog(Protocol):
    def all(self) -> list[Reference]: ...


@lru_cache(maxsize=2048)
def validated(payload):
    return Reference.model_validate_json(payload)


class SQLiteCatalog:
    def __init__(self, db):
        self.db = db

    def all(self):
        return [
            validated(r[0])
            for r in self.db.execute(
                "SELECT data FROM reference_recipes WHERE json_extract(data,'$.provenance')='published' ORDER BY id"
            )
        ]

    def load(self, path=DATA):
        rows = TypeAdapter(list[Reference]).validate_json(Path(path).read_bytes())
        if len({r.id for r in rows}) != len(rows):
            raise ValueError("Duplicate reference IDs")
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS reference_recipes(id TEXT PRIMARY KEY,data TEXT)"
        )
        self.db.executemany(
            "INSERT INTO reference_recipes VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE data!=excluded.data",
            [(r.id, r.model_dump_json()) for r in rows],
        )


if __name__ == "__main__":
    with sqlite3.connect(os.getenv("ANDAAZ_DB", "andaaz.sqlite")) as db:
        catalog = SQLiteCatalog(db)
        catalog.load(sys.argv[1])
        print(len(catalog.all()), "references available")
