import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Set

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from backend.app.api.deps import get_current_user, get_database
from backend.app.models.problem import Problem
from backend.app.models.progress import UserProblemProgress
from backend.app.models.user import User
from backend.app.models.user_profile import UserProfile
from backend.app.schemas.ml import (
    RecommendationResponse,
    SkillEstimateRequest,
    SkillEstimateResponse,
)
from backend.ml.recommender import recommend_problems
from backend.ml.skill_estimator import estimate_mastery

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ml", tags=["ml"])

MAX_RECOMMENDATIONS = 30
DEFAULT_RECOMMENDATIONS = 12
DEFAULT_TOPIC_SLUG = "arrays"


def _is_due(next_review_at: Any, now: datetime) -> bool:
    """True when a scheduled review date has arrived. Handles naive datetimes as UTC."""
    if next_review_at is None:
        return False
    if next_review_at.tzinfo is None:
        next_review_at = next_review_at.replace(tzinfo=timezone.utc)
    return next_review_at <= now


@router.post(
    "/estimate",
    response_model=SkillEstimateResponse,
    summary="Estimate skill mastery from self-ratings and solve history",
)
def estimate(payload: SkillEstimateRequest) -> SkillEstimateResponse:
    try:
        result = estimate_mastery(
            payload.self_ratings,
            payload.solve_history,
            payload.time_per_problem,
            payload.attempts,
            payload.hints_used,
        )
    except ValueError as exc:
        logger.warning("Skill estimation rejected input: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid skill estimation input: {exc}",
        ) from exc

    return SkillEstimateResponse(
        mastery=result.mastery,
        confidence=result.confidence,
        feature_importance=result.feature_importance,
        model_source=result.model_source,
    )


@router.get(
    "/recommend",
    response_model=List[RecommendationResponse],
    summary="Personalised problem recommendations",
)
def recommend(
    limit: int = Query(
        DEFAULT_RECOMMENDATIONS,
        ge=1,
        le=MAX_RECOMMENDATIONS,
        description="Maximum number of recommendations to return.",
    ),
    user: User = Depends(get_current_user),
    database: Session = Depends(get_database),
) -> List[RecommendationResponse]:
    profile = database.scalar(
        select(UserProfile).where(UserProfile.user_id == user.id)
    )
    mastery: Dict[str, Any] = (profile.mastery if profile and profile.mastery else {})

    progress = database.scalars(
        select(UserProblemProgress).where(UserProblemProgress.user_id == user.id)
    ).all()

    now = datetime.now(timezone.utc)
    solved_ids: Set[str] = set()
    due_ids: Set[str] = set()
    for item in progress:
        problem_key = str(item.problem_id)
        if item.status == "solved":
            solved_ids.add(problem_key)
        if _is_due(item.next_review_at, now):
            due_ids.add(problem_key)

    problems = database.scalars(
        select(Problem)
        .where(Problem.is_active.is_(True))
        .options(joinedload(Problem.topic))
    ).all()

    if not problems:
        return []

    candidates = [
        {
            "id": problem.id,
            "title": problem.title,
            "topic": problem.topic.slug if problem.topic else DEFAULT_TOPIC_SLUG,
            "difficulty": problem.difficulty,
            "popularity_score": problem.popularity_score,
        }
        for problem in problems
    ]

    ranked = recommend_problems(candidates, mastery, solved_ids, due_ids, limit)

    return [
        RecommendationResponse(
            problem_id=str(item["id"]),
            title=item["title"],
            topic=item["topic"],
            difficulty=item["difficulty"],
            score=item["score"],
            reason=item["reason"],
        )
        for item in ranked
    ]
