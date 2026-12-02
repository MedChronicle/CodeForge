"""Tests for backend.app.services.revision_service.calculate_sm2.

Contract assumed: calculate_sm2(progress, quality) -> (ease_factor, interval_days, repetition)
following the classic SM-2 algorithm (quality 0-5, ease floor 1.3).
"""
from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

import pytest

from backend.app.models.progress import UserProblemProgress
from backend.app.services.revision_service import calculate_sm2

EASE_FLOOR = 1.3


def make_progress(
    ease: float = 2.5, interval: int = 0, repetition: int = 0
) -> UserProblemProgress:
    return UserProblemProgress(
        user_id=uuid4(),
        problem_id=uuid4(),
        ease_factor=ease,
        interval_days=interval,
        repetition=repetition,
        next_review_at=datetime.now(UTC),
    )


def apply_review(progress: UserProblemProgress, quality: int) -> tuple[float, int, int]:
    """Run SM-2 and write the result back, like the service would."""
    ease, interval, repetition = calculate_sm2(progress, quality)
    progress.ease_factor = ease
    progress.interval_days = interval
    progress.repetition = repetition
    return ease, interval, repetition


# --------------------------------------------------------------------------
# Successful reviews
# --------------------------------------------------------------------------
def test_successful_sm2_reviews_expand_interval() -> None:
    progress = make_progress()
    _, first_interval, first_repetition = apply_review(progress, 5)
    ease, second_interval, second_repetition = apply_review(progress, 5)

    assert first_interval == 1
    assert first_repetition == 1
    assert second_interval == 6
    assert second_repetition == 2
    assert ease >= 2.5


def test_third_review_multiplies_interval_by_ease_factor() -> None:
    progress = make_progress()
    apply_review(progress, 5)
    apply_review(progress, 5)
    ease_before = progress.ease_factor
    _, third_interval, third_repetition = apply_review(progress, 5)

    assert third_repetition == 3
    assert third_interval == round(6 * ease_before)


def test_intervals_never_shrink_across_a_streak_of_good_reviews() -> None:
    progress = make_progress()
    intervals = [apply_review(progress, 4)[1] for _ in range(8)]
    assert intervals == sorted(intervals)
    assert intervals[-1] > intervals[0]


# --------------------------------------------------------------------------
# Failed reviews
# --------------------------------------------------------------------------
def test_low_quality_review_resets_repetition() -> None:
    progress = make_progress(ease=2.4, interval=12, repetition=4)
    ease, interval, repetition = calculate_sm2(progress, 1)

    assert ease >= EASE_FLOOR
    assert interval == 1
    assert repetition == 0


@pytest.mark.parametrize("quality", [0, 1, 2])
def test_any_failing_grade_resets_schedule(quality: int) -> None:
    progress = make_progress(ease=2.5, interval=30, repetition=6)
    _, interval, repetition = calculate_sm2(progress, quality)
    assert (interval, repetition) == (1, 0)


def test_recovery_after_failure_restarts_the_ladder() -> None:
    progress = make_progress(interval=30, repetition=6)
    apply_review(progress, 0)
    _, interval, repetition = apply_review(progress, 5)
    assert (interval, repetition) == (1, 1)


# --------------------------------------------------------------------------
# Ease factor behaviour
# --------------------------------------------------------------------------
@pytest.mark.parametrize("quality", range(6))
def test_ease_factor_never_drops_below_floor(quality: int) -> None:
    progress = make_progress(ease=EASE_FLOOR)
    for _ in range(10):
        ease, _, _ = apply_review(progress, quality)
        assert ease >= EASE_FLOOR


def test_perfect_reviews_increase_ease_and_poor_ones_decrease_it() -> None:
    ease_up, _, _ = calculate_sm2(make_progress(ease=2.5), 5)
    ease_down, _, _ = calculate_sm2(make_progress(ease=2.5), 3)
    assert ease_up > 2.5
    assert ease_down < 2.5


@pytest.mark.parametrize("quality", range(5))
def test_ease_is_monotonic_in_quality(quality: int) -> None:
    lower, _, _ = calculate_sm2(make_progress(ease=2.5), quality)
    higher, _, _ = calculate_sm2(make_progress(ease=2.5), quality + 1)
    assert higher >= lower


def test_borderline_pass_quality_three_keeps_progressing() -> None:
    _, interval, repetition = calculate_sm2(make_progress(), 3)
    assert interval == 1
    assert repetition == 1


# --------------------------------------------------------------------------
# Purity & validation
# --------------------------------------------------------------------------
def test_calculate_sm2_does_not_mutate_progress() -> None:
    progress = make_progress(ease=2.2, interval=6, repetition=2)
    calculate_sm2(progress, 4)
    assert (progress.ease_factor, progress.interval_days, progress.repetition) == (2.2, 6, 2)


def test_calculate_sm2_is_deterministic() -> None:
    progress = make_progress(ease=2.3, interval=6, repetition=2)
    assert calculate_sm2(progress, 4) == calculate_sm2(progress, 4)


@pytest.mark.parametrize("quality", [-1, 6, 100])
def test_out_of_range_quality_is_rejected(quality: int) -> None:
    # ASSUMPTION: implementation raises ValueError for quality outside 0-5.
    with pytest.raises(ValueError):
        calculate_sm2(make_progress(), quality)
