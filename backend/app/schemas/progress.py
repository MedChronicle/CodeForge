from datetime import date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from backend.app.schemas.common import ORMModel

ProgressStatus = Literal["todo", "in_progress", "solved", "revisit"]
Difficulty = Literal["Easy", "Medium", "Hard"]

Count = Annotated[int, Field(ge=0)]
Unit = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]  # assumes a 0 to 1 scale
Notes = Annotated[str, StringConstraints(max_length=4000)]


class ProgressUpdate(BaseModel):
    """Full update: fields you leave out are reset to their defaults."""

    model_config = ConfigDict(extra="forbid")

    status: ProgressStatus
    notes: Notes = ""
    bookmarked: bool = False
    attempts: int = Field(default=0, ge=0, le=1000)
    hints_used: int = Field(default=0, ge=0, le=100)
    total_time_seconds: int = Field(default=0, ge=0, le=86_400)
    score: Unit = 0.0


class ProgressPatch(BaseModel):
    """Partial update: only the fields the client sends are changed."""

    model_config = ConfigDict(extra="forbid")

    status: ProgressStatus | None = None
    notes: Notes | None = None
    bookmarked: bool | None = None
    attempts: int | None = Field(default=None, ge=0, le=1000)
    hints_used: int | None = Field(default=None, ge=0, le=100)
    total_time_seconds: int | None = Field(default=None, ge=0, le=86_400)
    score: Unit | None = None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Send at least one field to update.")
        return self


class ProgressResponse(ORMModel):
    id: UUID
    problem_id: UUID
    status: ProgressStatus
    notes: str
    bookmarked: bool
    attempts: Count
    hints_used: Count
    total_time_seconds: Count
    last_score: Unit
    solved_at: datetime | None
    next_review_at: datetime | None
    interval_days: Count
    repetition: Count


class SolvedPoint(BaseModel):
    date: date
    solved: Count


class TopicMastery(BaseModel):
    topic: str
    mastery: Unit
    solved: Count


class DifficultyCount(BaseModel):
    difficulty: Difficulty
    count: Count


class ActivityItem(BaseModel):
    title: str
    status: ProgressStatus
    updated_at: datetime


class Badge(BaseModel):
    name: str
    description: str
    unlocked: bool


class AnalyticsResponse(ORMModel):
    total_problems: Count
    solved_problems: Count
    in_progress_problems: Count
    revisit_problems: Count
    xp: Count
    level: int = Field(ge=1)
    current_streak: Count
    longest_streak: Count
    solved_over_time: list[SolvedPoint]
    mastery_by_topic: list[TopicMastery]
    difficulty_distribution: list[DifficultyCount]
    recent_activity: list[ActivityItem]
    badges: list[Badge]
