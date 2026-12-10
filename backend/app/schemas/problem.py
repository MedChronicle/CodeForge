from typing import Annotated, Literal, Self
from urllib.parse import urlparse
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from backend.app.schemas.common import ORMModel

Difficulty = Literal["Easy", "Medium", "Hard"]
ProgressStatus = Literal["todo", "in_progress", "solved", "revisit"]
# Same values as the onboarding schema; import it from there if you prefer one source
Language = Literal["cpp", "java", "python", "javascript", "go", "csharp", "kotlin"]


def _http_url(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must start with http:// or https://")
    return value


def _unique_in_order(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


def _lower(value: object) -> object:
    return value.strip().lower() if isinstance(value, str) else value


Slug = Annotated[str, StringConstraints(min_length=2, max_length=140, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=180)]
Url = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=10, max_length=500),
    AfterValidator(_http_url),
]
Tag = Annotated[str, BeforeValidator(_lower), StringConstraints(min_length=1, max_length=40)]
Company = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]

Tags = Annotated[list[Tag], Field(max_length=20), AfterValidator(_unique_in_order)]
Companies = Annotated[list[Company], Field(max_length=20), AfterValidator(_unique_in_order)]
Prerequisites = Annotated[list[Slug], Field(max_length=20), AfterValidator(_unique_in_order)]
Templates = dict[Language, Annotated[str, StringConstraints(max_length=20_000)]]
Explanations = dict[Language, Annotated[str, StringConstraints(max_length=10_000)]]
Minutes = Annotated[int, Field(ge=5, le=240)]
Popularity = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]


class ProblemBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    topic_id: UUID
    slug: Slug
    title: Title
    difficulty: Difficulty
    tags: Tags = Field(default_factory=list)
    companies: Companies = Field(default_factory=list)
    external_url: Url
    estimated_minutes: Minutes
    prerequisites: Prerequisites = Field(default_factory=list)
    starter_templates: Templates = Field(default_factory=dict)
    approach_explanations: Explanations = Field(default_factory=dict)
    popularity_score: Popularity = 0.5

    @model_validator(mode="after")
    def no_self_prerequisite(self) -> Self:
        if self.slug in self.prerequisites:
            raise ValueError("A problem cannot be its own prerequisite.")
        return self


class ProblemCreate(ProblemBase):
    pass


class ProblemUpdate(BaseModel):
    """Partial update: only the fields the client sends are changed."""

    model_config = ConfigDict(extra="forbid")

    topic_id: UUID | None = None
    title: Title | None = None
    difficulty: Difficulty | None = None
    tags: Tags | None = None
    companies: Companies | None = None
    external_url: Url | None = None
    estimated_minutes: Minutes | None = None
    prerequisites: Prerequisites | None = None
    starter_templates: Templates | None = None
    approach_explanations: Explanations | None = None
    popularity_score: Popularity | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Send at least one field to update.")
        return self


class ProblemResponse(ORMModel):
    id: UUID
    topic_id: UUID
    topic_slug: str | None = None
    topic_name: str | None = None
    slug: str
    title: str
    difficulty: Difficulty
    tags: list[str]
    companies: list[str]
    external_url: str
    estimated_minutes: int
    prerequisites: list[str]
    starter_templates: dict[str, str]
    approach_explanations: dict[str, str]
    popularity_score: float


class ProblemFilters(BaseModel):
    """Query parameters for the problem list. Use: `filters: Annotated[ProblemFilters, Query()]`."""

    model_config = ConfigDict(extra="forbid")

    topic: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = None
    difficulty: Difficulty | None = None
    company: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] | None = None
    status: ProgressStatus | None = None
    search: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] | None = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=30, ge=1, le=100)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size
