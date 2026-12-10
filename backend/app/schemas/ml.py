from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from backend.app.schemas.common import ORMModel

Difficulty = Literal["Easy", "Medium", "Hard"]

TopicSlug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)]

# Adjust these to the scales your model was trained on
MAX_SELF_RATING = 5.0
SelfRating = Annotated[float, Field(ge=0, le=MAX_SELF_RATING, allow_inf_nan=False)]
Unit = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]  # 0 to 1


class SolveRecord(BaseModel):
    """One past attempt. Unknown extra keys are kept, so existing clients still work."""

    model_config = ConfigDict(extra="allow")

    topic: TopicSlug | None = None
    difficulty: Difficulty | None = None
    solved: bool | None = None
    time_seconds: float | None = Field(default=None, ge=0, le=86_400, allow_inf_nan=False)
    attempts: int | None = Field(default=None, ge=0, le=1000)
    hints_used: int | None = Field(default=None, ge=0, le=1000)


class SkillEstimateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    self_ratings: dict[TopicSlug, SelfRating] = Field(default_factory=dict, max_length=50)
    solve_history: list[SolveRecord] = Field(default_factory=list, max_length=1000)
    time_per_problem: float = Field(default=35.0, ge=1, le=1000, allow_inf_nan=False)
    attempts: float = Field(default=1.0, ge=0, le=1000, allow_inf_nan=False)
    hints_used: float = Field(default=0.0, ge=0, le=1000, allow_inf_nan=False)


class SkillEstimateResponse(ORMModel):
    mastery: dict[str, Unit]
    confidence: dict[str, Unit]
    feature_importance: dict[str, Annotated[float, Field(ge=0, allow_inf_nan=False)]]
    model_source: str


class RecommendationResponse(ORMModel):
    problem_id: str
    title: str
    topic: str
    difficulty: Difficulty
    score: float = Field(allow_inf_nan=False)
    reason: str
