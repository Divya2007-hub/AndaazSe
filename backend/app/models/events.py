from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: UUID = Field(default_factory=uuid4)
    transcript: str = Field(min_length=1)
    source: Literal["manual", "speech", "visual", "system"] = "manual"


class Change(Input):
    quantity: Decimal = Field(gt=0, max_digits=14, decimal_places=6)
    estimated: bool = False


class Event(Input):
    action: Literal["add", "plan", "confirm", "remove", "replace", "correct",
                    "instruction", "cue", "complete", "undo", "suggest"]
    ingredient: str | None = Field(None, min_length=1)
    replacement: str | None = Field(None, min_length=1)
    quantity: Decimal | None = Field(None, gt=0, max_digits=14, decimal_places=6)
    unit: Literal["kg", "g", "l", "litre", "ml", "tsp", "tbsp", "cup", "piece"] | None = None
    estimated: bool = False
    target: UUID | None = None

    @field_validator("ingredient", "replacement", "unit", mode="before")
    @classmethod
    def normalize(cls, value):
        return value.strip().casefold() if isinstance(value, str) else value


class Entry(Event):
    session_id: UUID
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    status: Literal["confirmed", "planned", "suggested"] = "confirmed"
