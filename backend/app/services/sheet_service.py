import logging
from datetime import date, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from backend.app.core.exceptions import DomainError, NotFoundError
from backend.app.models.problem import Problem
from backend.app.models.sheet import LearningSheet, SheetDay, SheetItem
from backend.app.models.topic import Topic
from backend.app.models.user import User
from backend.app.schemas.sheet import SheetGenerateRequest
from backend.ml.sheet_generator import generate_day_plan

logger = logging.getLogger(__name__)


def build_problem_dict(problem: Problem) -> dict[str, Any]:
    topic = problem.topic
    return {
        "id": str(problem.id),
        "topic": topic.slug if topic else "unknown",
        "topic_name": topic.name if topic else "Unknown",
        "title": problem.title,
        "difficulty": problem.difficulty,
        "estimated_minutes": problem.estimated_minutes,
        "prerequisites": problem.prerequisites,
    }


def _build_topic_dict(topic: Topic) -> dict[str, Any]:
    return {
        "slug": topic.slug,
        "name": topic.name,
        "prerequisites": topic.prerequisites,
        "order_index": topic.order_index,
    }


def _load_catalog(database: Session) -> tuple[list[Topic], list[Problem]]:
    topics = list(
        database.scalars(
            select(Topic).where(Topic.is_active.is_(True)).order_by(Topic.order_index)
        )
    )
    problems = list(
        database.scalars(
            select(Problem)
            .where(Problem.is_active.is_(True))
            .options(joinedload(Problem.topic))
            # The id breaks popularity ties, so the input order is stable.
            .order_by(Problem.popularity_score.desc(), Problem.id)
        )
    )
    if not topics or not problems:
        raise DomainError("Seed topics and problems before generating a sheet", 409)
    return topics, problems


def _build_day(
    day_data: dict[str, Any], starts_on: date, problem_ids: dict[str, UUID]
) -> SheetDay:
    number = day_data["day_number"]
    day = SheetDay(
        day_number=number,
        date=starts_on + timedelta(days=number - 1),
        focus_topic=day_data["focus_topic"],
        estimated_minutes=day_data["estimated_minutes"],
    )
    known = [pid for pid in day_data["problem_ids"] if pid in problem_ids]
    if len(known) != len(day_data["problem_ids"]):
        logger.warning("Day %s of the plan contains unknown problem ids", number)
    for position, pid in enumerate(known, start=1):
        day.items.append(SheetItem(problem_id=problem_ids[pid], position=position))
    return day


def generate_sheet(
    database: Session,
    user_id: UUID,
    payload: SheetGenerateRequest,
    *,
    commit: bool = True,
) -> LearningSheet:
    """Create a new active sheet and deactivate the previous ones.

    With commit=False the caller owns the transaction (commit and rollback).
    """
    try:
        topics, problems = _load_catalog(database)
        plan = generate_day_plan(
            topics=[_build_topic_dict(topic) for topic in topics],
            problems=[build_problem_dict(problem) for problem in problems],
            goal=payload.goal,
            timeline_days=payload.timeline_days,
            daily_minutes=payload.daily_minutes,
            mastery=payload.mastery,
        )
        if not plan:
            # Keep the old sheet rather than replace it with an empty one.
            raise DomainError("Could not build a plan from these settings", 409)

        # Lock the user so concurrent requests cannot leave two active sheets.
        if database.scalar(select(User.id).where(User.id == user_id).with_for_update()) is None:
            raise NotFoundError("User not found")

        database.execute(
            update(LearningSheet)
            .where(LearningSheet.user_id == user_id, LearningSheet.is_active.is_(True))
            .values(is_active=False)
        )

        starts_on = date.today()  # Read once, so all dates agree around midnight.
        sheet = LearningSheet(
            user_id=user_id,
            title=f"{payload.timeline_days}-Day {payload.goal.replace('_', ' ').title()} Forge",
            goal=payload.goal,
            timeline_days=payload.timeline_days,
            daily_minutes=payload.daily_minutes,
            starts_on=starts_on,
        )
        problem_ids = {str(problem.id): problem.id for problem in problems}
        sheet.days.extend(_build_day(day, starts_on, problem_ids) for day in plan)
        database.add(sheet)

        if commit:
            database.commit()
            database.refresh(sheet)
        else:
            database.flush()
    except Exception:
        if commit:
            database.rollback()
        raise
    return sheet


def get_active_sheet(database: Session, user_id: UUID) -> LearningSheet:
    sheet = database.scalar(
        select(LearningSheet)
        .where(LearningSheet.user_id == user_id, LearningSheet.is_active.is_(True))
        .options(
            selectinload(LearningSheet.days)
            .selectinload(SheetDay.items)
            .joinedload(SheetItem.problem)
            .joinedload(Problem.topic)
        )
        .order_by(LearningSheet.created_at.desc())
        .limit(1)
    )
    if sheet is None:
        raise NotFoundError("No active learning sheet. Complete onboarding first.")
    return sheet
