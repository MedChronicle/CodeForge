from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from backend.app.core.exceptions import NotFoundError
from backend.app.models.problem import Problem
from backend.app.models.progress import UserProblemProgress
from backend.app.models.user import User
from backend.app.models.user_profile import UserProfile
from backend.app.schemas.progress import ProgressUpdate

SOLVED = "solved"
XP_BY_DIFFICULTY = {"Easy": 20, "Medium": 40, "Hard": 70}
DEFAULT_XP = XP_BY_DIFFICULTY["Easy"]
XP_PER_LEVEL = 500


def _find_locked(database: Session, model: type, *conditions: Any) -> Any:
    """Fetch one row, locked and reloaded, so updates are not lost."""
    return database.scalar(
        select(model)
        .where(*conditions)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def _get_or_insert(database: Session, model: type, **keys: Any) -> Any:
    """Return the locked row matching keys, inserting it if needed. Does not commit."""
    conditions = [getattr(model, name) == value for name, value in keys.items()]
    row = _find_locked(database, model, *conditions)
    if row is not None:
        return row
    try:
        with database.begin_nested():
            row = model(**keys)
            database.add(row)
    except IntegrityError:
        # Another request may have inserted it first.
        row = _find_locked(database, model, *conditions)
        if row is None:
            raise
    return row


def get_or_create_progress(database: Session, user_id: UUID, problem_id: UUID) -> UserProblemProgress:
    if database.scalar(select(Problem.id).where(Problem.id == problem_id)) is None:
        raise NotFoundError("Problem not found")
    return _get_or_insert(database, UserProblemProgress, user_id=user_id, problem_id=problem_id)


def update_progress(
    database: Session, user: User, problem_id: UUID, payload: ProgressUpdate
) -> UserProblemProgress:
    try:
        progress = get_or_create_progress(database, user.id, problem_id)
        now = datetime.now(UTC)
        newly_solved = payload.status == SOLVED and progress.status != SOLVED
        # solved_at is never cleared here, so it marks whether XP was already given.
        first_solve = payload.status == SOLVED and progress.solved_at is None and newly_solved

        progress.status = payload.status
        progress.notes = payload.notes.strip()
        progress.bookmarked = payload.bookmarked
        progress.attempts = payload.attempts
        progress.hints_used = payload.hints_used
        progress.total_time_seconds = payload.total_time_seconds
        progress.last_score = payload.score

        if payload.status == SOLVED and progress.solved_at is None:
            progress.solved_at = now
        if newly_solved:
            progress.next_review_at = now
            # Re-solving counts towards the streak but earns no extra XP.
            xp = problem_xp(database, problem_id) if first_solve else 0
            update_streak_and_xp(database, user, xp_delta=xp)

        database.commit()
    except Exception:
        database.rollback()
        raise

    database.refresh(progress)
    return progress


def problem_xp(database: Session, problem_id: UUID) -> int:
    difficulty = database.scalar(select(Problem.difficulty).where(Problem.id == problem_id))
    return XP_BY_DIFFICULTY.get(difficulty, DEFAULT_XP)


def _next_streak(current: int, last_activity: str | None, today: date) -> int:
    """Streak after activity today: same day keeps it, a missed day restarts it."""
    if last_activity == today.isoformat():
        return max(current, 1)
    if last_activity == (today - timedelta(days=1)).isoformat():
        return current + 1
    return 1


def update_streak_and_xp(database: Session, user: User, xp_delta: int) -> None:
    """Apply activity to the user's profile. The caller commits."""
    profile = _get_or_insert(database, UserProfile, user_id=user.id)
    today = date.today()
    profile.current_streak = _next_streak(
        profile.current_streak or 0, profile.last_activity_date, today
    )
    profile.longest_streak = max(profile.longest_streak or 0, profile.current_streak)
    profile.last_activity_date = today.isoformat()
    profile.xp = (profile.xp or 0) + xp_delta
    profile.level = profile.xp // XP_PER_LEVEL + 1


def list_user_progress(database: Session, user_id: UUID) -> list[UserProblemProgress]:
    return list(
        database.scalars(
            select(UserProblemProgress)
            .where(UserProblemProgress.user_id == user_id)
            .options(joinedload(UserProblemProgress.problem).joinedload(Problem.topic))
            .order_by(UserProblemProgress.updated_at.desc(), UserProblemProgress.id)
        )
    )
