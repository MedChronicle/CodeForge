"""Convert ORM models into API response schemas."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from operator import attrgetter
from typing import Any

from backend.app.models.problem import Problem
from backend.app.models.resource import Resource
from backend.app.models.sheet import LearningSheet
from backend.app.models.topic import Topic
from backend.app.schemas.problem import ProblemResponse
from backend.app.schemas.resource import ResourceResponse
from backend.app.schemas.sheet import SheetResponse
from backend.app.schemas.topic import TopicResponse

__all__ = [
    "problem_response",
    "problem_responses",
    "topic_response",
    "topic_responses",
    "resource_response",
    "resource_responses",
    "sheet_response",
]

StatusMap = Mapping[Any, str]  # problem id -> user's status


def _attrs(source: object, *names: str) -> dict[str, Any]:
    """Copy same-named attributes from a model into a dict."""
    return {name: getattr(source, name) for name in names}


def problem_response(problem: Problem, status: str | None = None) -> ProblemResponse:
    topic = problem.topic
    data = _attrs(
        problem,
        "id", "topic_id", "slug", "title", "difficulty", "tags", "companies",
        "external_url", "estimated_minutes", "prerequisites",
        "starter_templates", "approach_explanations", "popularity_score",
    )
    data["topic_slug"] = topic.slug if topic else None
    data["topic_name"] = topic.name if topic else None
    # Sent only when supplied, so the schema's own default still applies.
    if status is not None:
        data["status"] = status
    return ProblemResponse(**data)


def problem_responses(
    problems: Iterable[Problem], statuses: StatusMap | None = None
) -> list[ProblemResponse]:
    statuses = statuses or {}
    return [problem_response(p, statuses.get(p.id)) for p in problems]


def topic_response(
    topic: Topic,
    problem_count: int | None = None,
    resource_count: int | None = None,
) -> TopicResponse:
    """Pass precomputed counts to avoid loading whole relationships."""
    if problem_count is None:
        problem_count = len(topic.problems or ())
    if resource_count is None:
        resource_count = len(topic.resources or ())
    return TopicResponse(
        **_attrs(
            topic,
            "id", "slug", "name", "description", "order_index",
            "prerequisites", "notes_markdown", "color",
        ),
        problem_count=problem_count,
        resource_count=resource_count,
    )


def topic_responses(topics: Iterable[Topic]) -> list[TopicResponse]:
    return [topic_response(t) for t in sorted(topics, key=attrgetter("order_index"))]


def resource_response(resource: Resource) -> ResourceResponse:
    topic = resource.topic
    return ResourceResponse(
        **_attrs(
            resource,
            "id", "topic_id", "title", "channel", "url", "kind", "description",
        ),
        topic_name=topic.name if topic else None,
    )


def resource_responses(resources: Iterable[Resource]) -> list[ResourceResponse]:
    return [resource_response(r) for r in resources]


def _item_payload(item: Any, statuses: StatusMap) -> dict[str, Any]:
    problem = item.problem
    return {
        **_attrs(item, "id", "position"),
        "problem": problem_response(problem, statuses.get(problem.id)),
    }


def _day_payload(day: Any, statuses: StatusMap) -> dict[str, Any]:
    items = sorted(day.items, key=attrgetter("position"))
    return {
        **_attrs(day, "id", "day_number", "date", "focus_topic", "estimated_minutes"),
        "items": [_item_payload(item, statuses) for item in items],
    }


def sheet_response(
    sheet: LearningSheet, statuses: StatusMap | None = None
) -> SheetResponse:
    statuses = statuses or {}
    days = sorted(sheet.days, key=attrgetter("day_number"))
    return SheetResponse(
        **_attrs(
            sheet,
            "id", "title", "goal", "timeline_days", "daily_minutes", "starts_on",
        ),
        days=[_day_payload(day, statuses) for day in days],
    )
