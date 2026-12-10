from datetime import datetime
from math import ceil
from typing import Annotated, Any, Generic, Self, TypeVar
from uuid import UUID

from fastapi import Query
from pydantic import BaseModel, ConfigDict, Field, computed_field

T = TypeVar("T")

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 20


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class MessageResponse(BaseModel):
    message: str


class ErrorResponse(BaseModel):
    detail: str


class IDResponse(BaseModel):
    id: UUID


class PaginationParams(BaseModel):
    """Query parameters shared by every list endpoint."""

    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size

    @property
    def limit(self) -> int:
        return self.page_size


# Use as a route parameter: `params: PaginationQuery`
PaginationQuery = Annotated[PaginationParams, Query()]


class Pagination(BaseModel):
    page: int = Field(ge=1)
    page_size: int = Field(ge=1, le=MAX_PAGE_SIZE)
    total: int = Field(ge=0)

    @computed_field
    @property
    def pages(self) -> int:
        return ceil(self.total / self.page_size)

    @computed_field
    @property
    def has_next(self) -> bool:
        return self.page < self.pages

    @computed_field
    @property
    def has_previous(self) -> bool:
        return self.page > 1


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    pagination: Pagination

    @classmethod
    def create(cls, items: list[Any], params: PaginationParams, total: int) -> Self:
        return cls(
            items=items,
            pagination=Pagination(page=params.page, page_size=params.page_size, total=total),
        )


class TimestampResponse(ORMModel):
    created_at: datetime
    updated_at: datetime
