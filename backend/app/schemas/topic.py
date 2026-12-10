from typing import Annotated, Self
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from backend.app.schemas.common import ORMModel

# Lowercase words joined by single hyphens, e.g. "dynamic-programming"
Slug = Annotated[
    str,
    StringConstraints(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$"),
]
HexColor = Annotated[
    str,
    StringConstraints(pattern=r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$"),
]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
Description = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=10, max_length=500)
]
Notes = Annotated[str, StringConstraints(max_length=50_000)]


def _unique_in_order(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


Prerequisites = Annotated[
    list[Slug], Field(max_length=20), AfterValidator(_unique_in_order)
]


class TopicBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: Slug
    name: Name
    description: Description
    order_index: int = Field(ge=0)
    prerequisites: Prerequisites = Field(default_factory=list)
    notes_markdown: Notes = ""
    color: HexColor = "#8b5cf6"

    @model_validator(mode="after")
    def no_self_prerequisite(self) -> Self:
        if self.slug in self.prerequisites:
            raise ValueError("A topic cannot be its own prerequisite.")
        return self


class TopicCreate(TopicBase):
    pass


class TopicUpdate(BaseModel):
    """Partial update: only the fields the client sends are changed."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    description: Description | None = None
    order_index: int | None = Field(default=None, ge=0)
    prerequisites: Prerequisites | None = None
    notes_markdown: Notes | None = None
    color: HexColor | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Send at least one field to update.")
        return self


class TopicResponse(ORMModel):
    id: UUID
    slug: str
    name: str
    description: str
    order_index: int
    prerequisites: list[str]
    notes_markdown: str
    color: str
    problem_count: int = 0
    resource_count: int = 0
