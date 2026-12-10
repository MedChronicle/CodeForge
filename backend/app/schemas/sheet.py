from datetime import date as Date
from typing import Annotated
from uuid import UUID

from pydantic import ConfigDict, Field, StringConstraints

from backend.app.schemas.common import ORMModel
from backend.app.schemas.problem import ProblemResponse

Goal = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=40)]
TopicSlug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)]
# Assumes mastery is stored on a 0 to 1 scale
MasteryScore = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]


class SheetGenerateRequest(ORMModel):
    model_config = ConfigDict(extra="forbid")

    goal: Goal
    timeline_days: int = Field(ge=30, le=365)
    daily_minutes: int = Field(ge=15, le=480)
    mastery: dict[TopicSlug, MasteryScore] = Field(default_factory=dict, max_length=50)


class SheetItemResponse(ORMModel):
    id: UUID
    position: int = Field(ge=0)
    problem: ProblemResponse


class SheetDayResponse(ORMModel):
    id: UUID
    day_number: int = Field(ge=1)
    date: Date
    focus_topic: str
    estimated_minutes: int = Field(ge=0)
    items: list[SheetItemResponse]


class SheetResponse(ORMModel):
    id: UUID
    title: str
    goal: str
    timeline_days: int
    daily_minutes: int
    starts_on: Date
    days: list[SheetDayResponse]
