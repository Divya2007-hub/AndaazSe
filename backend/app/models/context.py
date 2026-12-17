from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Proposal(Schema):
    action: Literal[
        "add",
        "plan",
        "confirm",
        "remove",
        "replace",
        "correct",
        "instruction",
        "cue",
        "completion",
        "ignore",
        "negative",
        "fragment",
    ]
    ingredient: str | None = Field(None, min_length=1, max_length=100)
    replacement: str | None = Field(None, min_length=1, max_length=100)
    phrase: str = Field(min_length=1, max_length=2000)
    quantity: Decimal | None = Field(None, gt=0, max_digits=14, decimal_places=6)
    unit: (
        Literal["kg", "g", "l", "litre", "ml", "tsp", "tbsp", "cup", "piece"] | None
    ) = None
    status: Literal["confirmed", "planned", "unresolved", "suggested", "ignored"]
    target: UUID | None = None
    segment_ids: list[UUID] = Field(min_length=1, max_length=5)
    evidence: list[UUID] = Field(default_factory=list, max_length=6)
    confidence: float = Field(ge=0, le=1)
    summary: str = Field(min_length=1, max_length=300)
    review: bool
    supersedes: UUID | None = None

    @model_validator(mode="after")
    def consistent(self):
        if self.action in ("add", "plan", "replace", "correct") and not self.review:
            if not (self.ingredient and self.unit and self.quantity):
                raise ValueError("Incomplete measurement")
        if self.action in ("correct", "confirm") and not self.target:
            raise ValueError("Missing reference")
        if self.action == "replace" and not self.replacement:
            raise ValueError("Missing substitution")
        return self


class Extraction(Schema):
    dish: str | None = Field(None, max_length=100)
    events: list[Proposal] = Field(min_length=1, max_length=32)


class Request(Schema):
    segment_id: UUID
    text: str = Field(min_length=1, max_length=2000)
    context: dict
    evidence: list[UUID] = Field(default_factory=list)


class Decision(Schema):
    dismiss: bool = False
    keep_unknown: bool = False
    revision: int | None = None
    ingredient: str | None = Field(None, min_length=1, max_length=100)
    quantity: Decimal | None = Field(None, gt=0, max_digits=14, decimal_places=6)
    unit: (
        Literal["kg", "g", "l", "litre", "ml", "tsp", "tbsp", "cup", "piece"] | None
    ) = None
    estimated: bool = False
