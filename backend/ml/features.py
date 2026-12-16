"""Turn a learner's self-rating and solve history into model features."""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping
from typing import Any

import numpy as np


FEATURE_NAMES = [
    "self_rating",
    "solved_ratio",
    "avg_time_minutes",
    "attempts",
    "hints_used",
    "recent_success",
]

# Changing any of these changes what the model sees, so retrain afterwards.
MAX_SELF_RATING = 5.0
MAX_TIME_MINUTES = 120.0
MAX_ATTEMPTS = 8.0
MAX_HINTS = 5.0
RECENT_WINDOW = 5

# Used when there is no history, or a field is missing or invalid.
DEFAULT_TIME_MINUTES = 35.0
DEFAULT_ATTEMPTS = 1.0
DEFAULT_HINTS = 0.0
DEFAULT_RECENT_SUCCESS = 0.5


def clamp(value: float, low: float, high: float) -> float:
    number = float(value)
    if math.isnan(number):
        # Without this check, min() and max() would turn NaN into `high`.
        raise ValueError("value cannot be NaN")
    return max(low, min(high, number))


def _number(value: Any) -> float | None:
    """Return a finite, non-negative float, or None if the value is unusable."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) and number >= 0 else None


def _first(*values: float | None) -> float:
    return next(value for value in values if value is not None)


def _is_solved(row: Mapping[str, Any]) -> bool:
    solved = row.get("solved")
    if solved is None:
        return row.get("status") == "solved"
    if isinstance(solved, str):
        return solved.strip().lower() in {"true", "1", "yes"}
    return bool(solved)


def _minutes(row: Mapping[str, Any]) -> float:
    seconds = _number(row.get("total_time_seconds"))
    return _first(
        _number(row.get("time_minutes")),
        None if seconds is None else seconds / 60,
        DEFAULT_TIME_MINUTES,
    )


def _mean(values: list[float]) -> float:
    return sum(values) / len(values)


def aggregate_history(history: Iterable[Mapping[str, Any]]) -> dict[str, float]:
    """Summarise attempt rows, which must be ordered from oldest to newest."""
    rows = list(history)
    if not rows:
        return {
            "solved_ratio": 0.0,
            "avg_time_minutes": DEFAULT_TIME_MINUTES,
            "attempts": DEFAULT_ATTEMPTS,
            "hints_used": DEFAULT_HINTS,
            "recent_success": DEFAULT_RECENT_SUCCESS,
        }
    solved = [_is_solved(row) for row in rows]
    return {
        "solved_ratio": _mean(solved),
        "avg_time_minutes": _mean([_minutes(row) for row in rows]),
        "attempts": _mean([_first(_number(r.get("attempts")), DEFAULT_ATTEMPTS) for r in rows]),
        "hints_used": _mean([_first(_number(r.get("hints_used")), DEFAULT_HINTS) for r in rows]),
        "recent_success": _mean(solved[-RECENT_WINDOW:]),
    }


def make_feature_vector(
    self_rating: float,
    solve_history: Iterable[Mapping[str, Any]],
    time_per_problem: float | None = None,
    attempts: float | None = None,
    hints_used: float | None = None,
) -> np.ndarray:
    """Return a (1, n_features) array in FEATURE_NAMES order, each value in [0, 1].

    The optional arguments override the history averages. Invalid overrides are
    ignored. A NaN self_rating raises ValueError.
    """
    history = aggregate_history(solve_history)
    values = [
        clamp(self_rating / MAX_SELF_RATING, 0, 1),
        history["solved_ratio"],
        _first(_number(time_per_problem), history["avg_time_minutes"]) / MAX_TIME_MINUTES,
        _first(_number(attempts), history["attempts"]) / MAX_ATTEMPTS,
        _first(_number(hints_used), history["hints_used"]) / MAX_HINTS,
        history["recent_success"],
    ]
    return np.asarray([clamp(v, 0, 1) for v in values], dtype=float).reshape(1, -1)


def make_topic_feature_matrix(
    self_ratings: Mapping[str, float],
    solve_history: Iterable[Mapping[str, Any]],
) -> tuple[list[str], np.ndarray]:
    """Build one row per rated topic, using only that topic's history.

    Each history row needs a "topic" key to be counted. Returns the sorted
    topic names and an array of shape (n_topics, n_features).
    """
    by_topic: dict[str, list[Mapping[str, Any]]] = {}
    for row in solve_history:
        by_topic.setdefault(row.get("topic"), []).append(row)

    topics = sorted(self_ratings)
    if not topics:
        return [], np.empty((0, len(FEATURE_NAMES)))
    matrix = np.vstack(
        [make_feature_vector(self_ratings[t], by_topic.get(t, [])) for t in topics]
    )
    return topics, matrix
