from typing import Annotated, Literal, get_args

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
)

from backend.app.schemas.common import ORMModel

ExperienceLevel = Literal["beginner", "intermediate", "advanced"]
Language = Literal["cpp", "java", "python", "javascript", "go", "csharp", "kotlin"]
Goal = Literal["placements", "faang", "competitive_programming", "college_exams"]

# Kept so other modules that import these sets still work
SUPPORTED_EXPERIENCE = frozenset(get_args(ExperienceLevel))
SUPPORTED_LANGUAGES = frozenset(get_args(Language))
SUPPORTED_GOALS = frozenset(get_args(Goal))


def _clean(value: object) -> object:
    """Trim spaces and lowercase text, so "Python " is accepted as "python"."""
    return value.strip().lower() if isinstance(value, str) else value


def _unique_in_order(values: list) -> list:
    return list(dict.fromkeys(values))


Normalized = BeforeValidator(_clean)
Rating = Annotated[float, Field(ge=0, le=5, allow_inf_nan=False), AfterValidator(lambda v: round(v, 2))]
TopicKey = Annotated[str, Normalized, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)]
Unit = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]  # assumes a 0 to 1 scale


class OnboardingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    experience_level: Annotated[ExperienceLevel, Normalized]
    # An empty map is valid: the learner is treated as a beginner in every topic,
    # and the ML service turns that into cold-start estimates.
    self_ratings: dict[TopicKey, Rating] = Field(default_factory=dict, max_length=50)
    preferred_languages: Annotated[
        list[Annotated[Language, Normalized]],
        Field(min_length=1, max_length=len(SUPPORTED_LANGUAGES)),
        AfterValidator(_unique_in_order),
    ]
    goal: Annotated[Goal, Normalized]
    timeline_days: int = Field(ge=30, le=365)
    daily_minutes: int = Field(ge=15, le=480)


class ProfileResponse(ORMModel):
    experience_level: str
    self_ratings: dict[str, float]
    preferred_languages: list[str]
    goal: str
    timeline_days: int
    daily_minutes: int
    mastery: dict[str, Unit]
    xp: int = Field(ge=0)
    level: int = Field(ge=1)
    current_streak: int = Field(ge=0)
    longest_streak: int = Field(ge=0)
    onboarding_complete: bool
