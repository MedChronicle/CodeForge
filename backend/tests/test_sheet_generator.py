"""Tests for backend.ml.sheet_generator.

Assumed contract (adjust the marked tests if your implementation differs):
- topological_topics(topics) -> list of topics, prerequisites first,
  ties broken by order_index, deterministic.
- generate_day_plan(topics, problems, goal, num_days, minutes_per_day, scores)
  -> list of {"problem_ids": [...], "estimated_minutes": int, ...}
"""
from __future__ import annotations

import copy
from typing import Any

import pytest

from backend.ml.sheet_generator import generate_day_plan, topological_topics

Topic = dict[str, Any]
Problem = dict[str, Any]


# --------------------------------------------------------------------------
# Helpers & fixtures
# --------------------------------------------------------------------------
def make_topic(slug: str, order: int, prereqs: list[str] | None = None) -> Topic:
    return {
        "slug": slug,
        "name": slug.title(),
        "prerequisites": prereqs or [],
        "order_index": order,
    }


def make_problems(topic: str, start: int, count: int, difficulty: str, minutes: int) -> list[Problem]:
    return [
        {
            "id": str(i),
            "topic": topic,
            "title": f"{topic.title()} {i}",
            "difficulty": difficulty,
            "estimated_minutes": minutes,
        }
        for i in range(start, start + count)
    ]


@pytest.fixture
def topics() -> list[Topic]:
    return [
        make_topic("arrays", 1),
        make_topic("trees", 2, ["arrays"]),
    ]


@pytest.fixture
def problems() -> list[Problem]:
    return make_problems("arrays", 1, 4, "Easy", 20) + make_problems("trees", 5, 4, "Medium", 25)


def flatten(plan: list[dict[str, Any]]) -> list[str]:
    return [pid for day in plan for pid in day["problem_ids"]]


# --------------------------------------------------------------------------
# topological_topics
# --------------------------------------------------------------------------
def test_topics_are_topologically_ordered() -> None:
    topics = [
        make_topic("graphs", 3, ["trees"]),
        make_topic("arrays", 1),
        make_topic("trees", 2, ["arrays"]),
    ]
    ordered = [t["slug"] for t in topological_topics(topics)]
    assert ordered.index("arrays") < ordered.index("trees") < ordered.index("graphs")


def test_topological_order_is_deterministic_and_stable_under_shuffle() -> None:
    base = [
        make_topic("a", 1),
        make_topic("b", 2),
        make_topic("c", 3, ["a", "b"]),
        make_topic("d", 4, ["c"]),
    ]
    expected = [t["slug"] for t in topological_topics(base)]
    for shuffled in (base[::-1], base[2:] + base[:2]):
        assert [t["slug"] for t in topological_topics(shuffled)] == expected


def test_independent_topics_fall_back_to_order_index() -> None:
    topics = [make_topic("z", 3), make_topic("x", 1), make_topic("y", 2)]
    assert [t["slug"] for t in topological_topics(topics)] == ["x", "y", "z"]


def test_all_prerequisites_precede_dependents_in_a_diamond() -> None:
    topics = [
        make_topic("d", 4, ["b", "c"]),
        make_topic("b", 2, ["a"]),
        make_topic("c", 3, ["a"]),
        make_topic("a", 1),
    ]
    pos = {t["slug"]: i for i, t in enumerate(topological_topics(topics))}
    for topic in topics:
        for prereq in topic["prerequisites"]:
            assert pos[prereq] < pos[topic["slug"]]


def test_topological_topics_does_not_mutate_input() -> None:
    topics = [make_topic("b", 2, ["a"]), make_topic("a", 1)]
    snapshot = copy.deepcopy(topics)
    topological_topics(topics)
    assert topics == snapshot


def test_empty_topics_returns_empty_list() -> None:
    assert topological_topics([]) == []


def test_cycle_raises() -> None:  # ASSUMPTION: implementation raises ValueError
    topics = [make_topic("a", 1, ["b"]), make_topic("b", 2, ["a"])]
    with pytest.raises(ValueError):
        topological_topics(topics)


def test_unknown_prerequisite_is_rejected_or_ignored() -> None:  # ASSUMPTION: either is acceptable
    topics = [make_topic("a", 1, ["ghost"])]
    try:
        result = topological_topics(topics)
    except ValueError:
        return
    assert [t["slug"] for t in result] == ["a"]


# --------------------------------------------------------------------------
# generate_day_plan
# --------------------------------------------------------------------------
def test_day_plan_respects_time_budget_and_does_not_repeat_problems(
    topics: list[Topic], problems: list[Problem]
) -> None:
    plan = generate_day_plan(topics, problems, "placements", 6, 45, {"arrays": 0.3, "trees": 0.2})
    selected = flatten(plan)
    assert selected
    assert len(selected) == len(set(selected))
    assert all(day["estimated_minutes"] <= 45 for day in plan)
    assert len(plan) <= 6


@pytest.mark.parametrize("num_days,minutes", [(1, 30), (3, 45), (7, 60), (14, 120)])
def test_plan_invariants_hold_across_configurations(
    topics: list[Topic], problems: list[Problem], num_days: int, minutes: int
) -> None:
    plan = generate_day_plan(topics, problems, "placements", num_days, minutes, {})
    valid_ids = {p["id"] for p in problems}
    minutes_by_id = {p["id"]: p["estimated_minutes"] for p in problems}

    assert len(plan) <= num_days
    selected = flatten(plan)
    assert set(selected) <= valid_ids
    assert len(selected) == len(set(selected))
    for day in plan:
        assert day["estimated_minutes"] <= minutes
        # reported minutes must match the actual problems chosen
        assert day["estimated_minutes"] == sum(minutes_by_id[i] for i in day["problem_ids"])


def test_plan_is_deterministic(topics: list[Topic], problems: list[Problem]) -> None:
    args = (topics, problems, "placements", 6, 45, {"arrays": 0.3, "trees": 0.2})
    assert generate_day_plan(*args) == generate_day_plan(*args)


def test_plan_does_not_mutate_inputs(topics: list[Topic], problems: list[Problem]) -> None:
    topics_before, problems_before = copy.deepcopy(topics), copy.deepcopy(problems)
    generate_day_plan(topics, problems, "placements", 6, 45, {"arrays": 0.3})
    assert topics == topics_before
    assert problems == problems_before


def test_prerequisite_topics_are_scheduled_before_dependents(
    topics: list[Topic], problems: list[Problem]
) -> None:
    plan = generate_day_plan(topics, problems, "placements", 6, 45, {})
    topic_of = {p["id"]: p["topic"] for p in problems}
    seen = [topic_of[i] for i in flatten(plan)]
    if "trees" in seen and "arrays" in seen:
        assert seen.index("arrays") < seen.index("trees")


def test_empty_problem_pool_yields_no_problems(topics: list[Topic]) -> None:
    plan = generate_day_plan(topics, [], "placements", 5, 60, {})
    assert flatten(plan) == []


def test_problems_longer_than_daily_budget_are_never_scheduled(topics: list[Topic]) -> None:
    too_long = make_problems("arrays", 1, 3, "Hard", 90)
    plan = generate_day_plan(topics, too_long, "placements", 3, 60, {})
    assert flatten(plan) == []


def test_plan_does_not_exceed_available_problems(topics: list[Topic]) -> None:
    few = make_problems("arrays", 1, 2, "Easy", 10)
    plan = generate_day_plan(topics, few, "placements", 10, 120, {})
    assert sorted(flatten(plan)) == ["1", "2"]


def test_weaker_topics_are_prioritized_when_budget_is_tight() -> None:  # ASSUMPTION: scores = mastery (low = weak)
    topics = [make_topic("arrays", 1), make_topic("dp", 2)]
    problems = make_problems("arrays", 1, 3, "Easy", 30) + make_problems("dp", 4, 3, "Easy", 30)
    plan = generate_day_plan(topics, problems, "placements", 1, 30, {"arrays": 0.9, "dp": 0.1})
    chosen_topics = {p["topic"] for p in problems if p["id"] in set(flatten(plan))}
    assert chosen_topics == {"dp"}


@pytest.mark.parametrize("num_days,minutes", [(0, 45), (-1, 45), (3, 0), (3, -10)])
def test_invalid_budgets_are_rejected_or_produce_empty_plan(
    topics: list[Topic], problems: list[Problem], num_days: int, minutes: int
) -> None:  # ASSUMPTION: ValueError or empty plan
    try:
        plan = generate_day_plan(topics, problems, "placements", num_days, minutes, {})
    except ValueError:
        return
    assert flatten(plan) == []
