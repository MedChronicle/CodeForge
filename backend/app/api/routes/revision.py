from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_database
from backend.app.api.routes.errors import InFlightGuard, service_errors
from backend.app.api.routes.serializers import problem_response
from backend.app.models.user import User
from backend.app.schemas.revision import ReviewRequest, RevisionItemResponse
from backend.app.services.revision_service import due_revisions, review_progress

CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_database)]

router = APIRouter(prefix="/revision", tags=["revision"])

review_guard = InFlightGuard("This review is already being saved.")
NOT_FOUND = "Revision item not found."


def revision_response(item: Any) -> RevisionItemResponse:
    return RevisionItemResponse(
        progress_id=item.id,
        problem=problem_response(item.problem),
        due_at=item.next_review_at,
        interval_days=item.interval_days,
        repetition=item.repetition,
    )


@router.get("/today", response_model=list[RevisionItemResponse])
def today_queue(
    response: Response,
    user: CurrentUser,
    database: Database,
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[RevisionItemResponse]:
    user_id = user.id
    with service_errors(database, "due_revisions", user_id, NOT_FOUND):
        items = list(due_revisions(database, user_id))
        end = None if limit is None else offset + limit
        response.headers["X-Total-Count"] = str(len(items))
        response.headers["Cache-Control"] = "no-store"
        return [revision_response(item) for item in items[offset:end]]


@router.post(
    "/{progress_id}/review",
    response_model=RevisionItemResponse,
    responses={
        404: {"description": "Revision item not found"},
        409: {"description": "Duplicate or conflicting review"},
        422: {"description": "Invalid review"},
        503: {"description": "Database unavailable"},
    },
)
def review(
    progress_id: UUID,
    payload: ReviewRequest,
    user: CurrentUser,
    database: Database,
) -> RevisionItemResponse:
    user_id = user.id
    with (
        review_guard.claim((user_id, progress_id)),
        service_errors(database, "review_progress", user_id, NOT_FOUND),
    ):
        item = review_progress(database, user_id, progress_id, payload)
        if item is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_FOUND)
        return revision_response(item)
