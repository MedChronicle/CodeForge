from datetime import UTC, datetime, timedelta
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from backend.app.core.exceptions import NotFoundError
from backend.app.models.problem import Problem
from backend.app.models.progress import UserProblemProgress
from backend.app.schemas.revision import ReviewRequest

DEFAULT_EASE = 2.5
MIN_EASE = 1.3
PASSING_QUALITY = 3
FIRST_INTERVAL_DAYS = 1
SECOND_INTERVAL_DAYS = 6
MAX_INTERVAL_DAYS = 365  # Product choice, not part of SM-2.
MAX_HISTORY = 30
MAX_DUE_LIMIT = 100


class SM2Result(NamedTuple):
    """Still unpacks as (ease, interval, repetition)."""

    ease_factor: float
    interval_days: int
    repetition: int


def _clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def calculate_sm2(progress: UserProblemProgress, quality: int) -> SM2Result:
    """Return the updated ease factor, interval and repetition (SM-2 variant).

    Successful reviews give intervals of one day, six days, then the previous
    interval times the ease factor, capped at MAX_INTERVAL_DAYS. A failed
    review resets the repetition count and also lowers the ease factor.
    """
    quality = _clamp(quality, 0, 5)
    ease = DEFAULT_EASE if progress.ease_factor is None else progress.ease_factor
    interval = progress.interval_days or 0
    repetition = progress.repetition or 0

    miss = 5 - quality
    ease = max(MIN_EASE, ease + 0.1 - miss * (0.08 + miss * 0.02))

    if quality < PASSING_QUALITY:
        return SM2Result(ease, FIRST_INTERVAL_DAYS, 0)

    repetition += 1
    if repetition == 1:
        interval = FIRST_INTERVAL_DAYS
    elif repetition == 2:
        interval = SECOND_INTERVAL_DAYS
    else:
        interval = _clamp(round(interval * ease), 1, MAX_INTERVAL_DAYS)
    return SM2Result(ease, interval, repetition)


def review_progress(
    database: Session, user_id: UUID, progress_id: UUID, payload: ReviewRequest
) -> UserProblemProgress:
    """Record a review and schedule the next one."""
    try:
        # Lock the row so simultaneous reviews cannot overwrite each other.
        progress = database.scalar(
            select(UserProblemProgress)
            .where(
                UserProblemProgress.id == progress_id,
                UserProblemProgress.user_id == user_id,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if progress is None:
            raise NotFoundError("Revision item not found")

        reviewed_at = datetime.now(UTC)
        quality = _clamp(payload.quality, 0, 5)
        result = calculate_sm2(progress, quality)

        progress.ease_factor = result.ease_factor
        progress.interval_days = result.interval_days
        progress.repetition = result.repetition
        progress.next_review_at = reviewed_at + timedelta(days=result.interval_days)
        # Assign a new list so SQLAlchemy detects the JSON change.
        entry = {
            "quality": quality,
            "reviewed_at": reviewed_at.isoformat(),
            "interval_days": result.interval_days,
        }
        progress.review_history = [*(progress.review_history or []), entry][-MAX_HISTORY:]
        database.commit()
    except Exception:
        database.rollback()
        raise

    database.refresh(progress)
    return progress


def due_revisions(database: Session, user_id: UUID, limit: int = 20) -> list[UserProblemProgress]:
    """Return solved problems that are due, most overdue first."""
    return list(
        database.scalars(
            select(UserProblemProgress)
            .where(
                UserProblemProgress.user_id == user_id,
                UserProblemProgress.status == "solved",
                # NULL never satisfies <=, so unscheduled rows are excluded.
                UserProblemProgress.next_review_at <= datetime.now(UTC),
            )
            .options(joinedload(UserProblemProgress.problem).joinedload(Problem.topic))
            .order_by(UserProblemProgress.next_review_at, UserProblemProgress.id)
            .limit(_clamp(limit, 1, MAX_DUE_LIMIT))
        )
    )
