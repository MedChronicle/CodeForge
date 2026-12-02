
from __future__ import annotations

import importlib
from collections import Counter
from typing import Any

import pytest

VALID_DIFFICULTIES = {"Easy", "Medium", "Hard"}

def load_catalog() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Return (topics, problems). Replace the body with your real loader."""
    pytest.skip("load_catalog() is not wired to the real catalog yet")


@pytest.fixture(scope="module")
def catalog() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    return load_catalog()


@pytest.fixture(scope="module")
def topics(catalog) -> list[dict[str, Any]]:
    return catalog[0]


@pytest.fixture(scope="module")
def problems(catalog) -> list[dict[str, Any]]:
    return catalog[1]


# --------------------------------------------------------------------------
# Smoke tests (run without any catalog data)
# --------------------------------------------------------------------------
@pytest.mark.parametrize(
    "module_path, attribute",
    [
        ("backend.ml.sheet_generator", "generate_day_plan"),
        ("backend.ml.sheet_generator", "topological_topics"),
        ("backend.app.services.revision_service", "calculate_sm2"),
        ("backend.app.models.progress", "UserProblemProgress"),
    ],
)
def test_core_api_is_importable(module_path: str, attribute: str) -> None:
    module = importlib.import_module(module_path)
    assert hasattr(module, attribute), f"{module_path} is missing {attribute}"


# --------------------------------------------------------------------------
# Topic integrity
# --------------------------------------------------------------------------
def test_catalog_is_not_empty(topics, problems) -> None:
    assert topics
    assert problems


def test_topic_slugs_are_unique(topics) -> None:
    duplicates = [s for s, n in Counter(t["slug"] for t in topics).items() if n > 1]
    assert not duplicates, f"duplicate topic slugs: {duplicates}"


def test_topic_order_indexes_are_unique(topics) -> None:
    duplicates = [i for i, n in Counter(t["order_index"] for t in topics).items() if n > 1]
    assert not duplicates, f"duplicate order_index values: {duplicates}"


def test_topic_prerequisites_reference_existing_topics(topics) -> None:
    slugs = {t["slug"] for t in topics}
    missing = {
        (t["slug"], p) for t in topics for p in t["prerequisites"] if p not in slugs
    }
    assert not missing, f"unknown prerequisites: {sorted(missing)}"


def test_topics_have_no_self_dependency(topics) -> None:
    assert not [t["slug"] for t in topics if t["slug"] in t["prerequisites"]]


def test_topic_graph_is_acyclic(topics) -> None:
    from backend.ml.sheet_generator import topological_topics

    ordered = topological_topics(topics)
    assert len(ordered) == len(topics)


# --------------------------------------------------------------------------
# Problem integrity
# --------------------------------------------------------------------------
def test_problem_ids_are_unique(problems) -> None:
    duplicates = [i for i, n in Counter(p["id"] for p in problems).items() if n > 1]
    assert not duplicates, f"duplicate problem ids: {duplicates}"


def test_every_problem_belongs_to_a_known_topic(topics, problems) -> None:
    slugs = {t["slug"] for t in topics}
    orphans = [p["id"] for p in problems if p["topic"] not in slugs]
    assert not orphans, f"problems with unknown topic: {orphans}"


def test_problem_difficulties_are_valid(problems) -> None:
    bad = [(p["id"], p["difficulty"]) for p in problems if p["difficulty"] not in VALID_DIFFICULTIES]
    assert not bad, f"invalid difficulties: {bad}"


def test_problem_time_estimates_are_positive_integers(problems) -> None:
    bad = [
        p["id"]
        for p in problems
        if not isinstance(p["estimated_minutes"], int) or p["estimated_minutes"] <= 0
    ]
    assert not bad, f"bad estimated_minutes on: {bad}"


def test_problem_titles_are_non_empty_and_unique_per_topic(problems) -> None:
    assert all(p["title"].strip() for p in problems)
    pairs = Counter((p["topic"], p["title"].strip().lower()) for p in problems)
    duplicates = [pair for pair, n in pairs.items() if n > 1]
    assert not duplicates, f"duplicate titles within a topic: {duplicates}"


def test_every_topic_has_at_least_one_problem(topics, problems) -> None:
    covered = {p["topic"] for p in problems}
    empty = [t["slug"] for t in topics if t["slug"] not in covered]
    assert not empty, f"topics without problems: {empty}"


# --------------------------------------------------------------------------
# End to end: the real catalog produces a valid plan
# --------------------------------------------------------------------------
def test_catalog_produces_a_valid_study_plan(topics, problems) -> None:
    from backend.ml.sheet_generator import generate_day_plan

    plan = generate_day_plan(topics, problems, "placements", 30, 90, {})
    selected = [pid for day in plan for pid in day["problem_ids"]]

    assert selected
    assert len(selected) == len(set(selected))
    assert len(plan) <= 30
    assert all(day["estimated_minutes"] <= 90 for day in plan)
