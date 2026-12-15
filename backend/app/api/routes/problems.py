from typing import Any, List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from backend.app.api.deps import get_database, get_optional_user
from backend.app.api.routes.serializers import problem_response
from backend.app.models.problem import Problem
from backend.app.models.progress import UserProblemProgress
from backend.app.models.user import User
from backend.app.schemas.common import PaginatedResponse, Pagination
from backend.app.schemas.problem import ProblemResponse

router = APIRouter(prefix="/problems", tags=["problems"])

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 30


def _escape_like(value: str) -> str:
    """Escape LIKE wildcards so user input is matched literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get(
    "",
    response_model=PaginatedResponse[ProblemResponse],
    summary="List and filter problems",
)
def list_problems(
    topic: str | None = Query(None, max_length=100, description="Topic slug."),
    difficulty: str | None = Query(None, max_length=50),
    company: str | None = Query(None, max_length=100),
    status: str | None = Query(
        None,
        max_length=50,
        description="Filter by the current user's progress status (requires login).",
    ),
    search: str | None = Query(None, max_length=200, description="Title search."),
    page: int = Query(1, description="1-based page number."),
    page_size: int = Query(DEFAULT_PAGE_SIZE, description="Items per page (max 100)."),
    user: User | None = Depends(get_optional_user),
    database: Session = Depends(get_database),
) -> PaginatedResponse[ProblemResponse]:
    page = max(1, page)
    page_size = max(1, min(MAX_PAGE_SIZE, page_size))

    # A progress filter only makes sense for a signed-in user.
    if status and user is None:
        return PaginatedResponse(
            items=[],
            pagination=Pagination(page=page, page_size=page_size, total=0),
        )

    filters: List[Any] = [Problem.is_active.is_(True)]
    if topic:
        filters.append(Problem.topic.has(slug=topic))
    if difficulty:
        filters.append(Problem.difficulty == difficulty)
    if company:
        filters.append(Problem.companies.contains([company]))
    if search and search.strip():
        pattern = f"%{_escape_like(search.strip())}%"
        filters.append(Problem.title.ilike(pattern, escape="\\"))
    if status and user is not None:
        filters.append(
            Problem.id.in_(
                select(UserProblemProgress.problem_id).where(
                    UserProblemProgress.user_id == user.id,
                    UserProblemProgress.status == status,
                )
            )
        )

    total = database.scalar(select(func.count(Problem.id)).where(*filters)) or 0

    problems = database.scalars(
        select(Problem)
        .where(*filters)
        .options(joinedload(Problem.topic))
        .order_by(Problem.topic_id, Problem.difficulty, Problem.title, Problem.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse(
        items=[problem_response(problem) for problem in problems],
        pagination=Pagination(page=page, page_size=page_size, total=total),
    )


@router.get(
    "/{problem_id}",
    response_model=ProblemResponse,
    summary="Get a single problem",
    responses={404: {"description": "Problem not found"}},
)
def get_problem(
    problem_id: UUID,
    database: Session = Depends(get_database),
) -> ProblemResponse:
    problem = database.scalar(
        select(Problem)
        .where(Problem.id == problem_id, Problem.is_active.is_(True))
        .options(joinedload(Problem.topic))
    )
    if problem is None:
        raise HTTPException(status_code=404, detail="Problem not found")
    return problem_response(problem)
