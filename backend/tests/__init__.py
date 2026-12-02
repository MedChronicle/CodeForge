from __future__ import annotations

from typing import Any

__all__ = [
    "DEFAULT_PASSWORD",
    "DEFAULT_EMAIL",
    "VALID_DIFFICULTIES",
    "make_topic",
    "make_problem",
    "make_problems",
    "make_onboarding_payload",
    "flatten_plan",
]

# --------------------------------------------------------------------------
# Shared constants
# --------------------------------------------------------------------------
DEFAULT_EMAIL = "learner@example.com"
DEFAULT_PASSWORD = "secret123"
VALID_DIFFICULTIES = frozenset({"Easy", "Medium", "Hard"})


# --------------------------------------------------------------------------
# Catalog factories (plain dicts, matching the shapes used by sheet_generator)
# --------------------------------------------------------------------------
def make_topic(
    slug: str,
    order_index: int,
    prerequisites: list[str] | None = None,
    name: str | None = None,
) -> dict[str, Any]:
    """Build a topic dict. A fresh prerequisites list is created per call."""
    return {
        "slug": slug,
        "name": name or slug.replace("-", " ").title(),
        "prerequisites": list(prerequisites or []),
        "order_index": order_index,
    }


def make_problem(
    problem_id: int | str,
    topic: str,
    difficulty: str = "Easy",
    estimated_minutes: int = 20,
    title: str | None = None,
) -> dict[str, Any]:
    """Build a single problem dict with a string id."""
    if difficulty not in VALID_DIFFICULTIES:
        raise ValueError(f"difficulty must be one of {sorted(VALID_DIFFICULTIES)}")
    if estimated_minutes <= 0:
        raise ValueError("estimated_minutes must be positive")
    return {
        "id": str(problem_id),
        "topic": topic,
        "title": title or f"{topic.replace('-', ' ').title()} {problem_id}",
        "difficulty": difficulty,
        "estimated_minutes": estimated_minutes,
    }


def make_problems(
    topic: str,
    start: int,
    count: int,
    difficulty: str = "Easy",
    estimated_minutes: int = 20,
) -> list[dict[str, Any]]:
    """Build `count` problems for a topic with consecutive ids from `start`."""
    return [
        make_problem(i, topic, difficulty, estimated_minutes)
        for i in range(start, start + count)
    ]


# --------------------------------------------------------------------------
# Payload factories
# --------------------------------------------------------------------------
def make_onboarding_payload(**overrides: Any) -> dict[str, Any]:
    """Valid onboarding request data; override any field per test."""
    payload: dict[str, Any] = {
        "experience_level": "beginner",
        "self_ratings": {},
        "preferred_languages": ["python"],
        "goal": "placements",
        "timeline_days": 90,
        "daily_minutes": 60,
    }
    payload.update(overrides)
    return payload


# --------------------------------------------------------------------------
# Plan helpers
# --------------------------------------------------------------------------
def flatten_plan(plan: list[dict[str, Any]]) -> list[str]:
    """Return every scheduled problem id across all days, in order."""
    return [problem_id for day in plan for problem_id in day["problem_ids"]]
