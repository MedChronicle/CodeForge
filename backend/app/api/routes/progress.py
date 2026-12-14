"""Progress routes: list and update the user's problem progress."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_database
from backend.app.api.routes.errors import InFlightGuard, service_errors
from backend.app.models.user import User
from backend.app.schemas.progress import ProgressResponse, ProgressUpdate
from backend.app.services.progress_service import list_user_progress, update_progress

CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_database)]

router = APIRouter(prefix="/progress", tags=["progress"])

update_guard = InFlightGuard("This problem's progress is already being saved.")
NOT_FOUND = "Problem not found."


@router.get("", response_model=list[ProgressResponse])
def progress_list(
    response: Response,
    user: CurrentUser,
    database: Database,
    limit: Annotated[int | None, Query(ge=1, le=200)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[ProgressResponse]:
    user_id = user.id
    with service_errors(database, "list_user_progress", user_id):
        items = list(list_user_progress(database, user_id))
        end = None if limit is None else offset + limit
        response.headers["X-Total-Count"] = str(len(items))
        response.headers["Cache-Control"] = "private, no-store"
        return [ProgressResponse.model_validate(item) for item in items[offset:end]]


@router.put(
    "/{problem_id}",
    response_model=ProgressResponse,
    responses={
        404: {"description": "Problem not found"},
        409: {"description": "Duplicate or conflicting update"},
        422: {"description": "Invalid update"},
        503: {"description": "Database unavailable"},
    },
)
def update_problem_progress(
    problem_id: UUID,
    payload: ProgressUpdate,
    user: CurrentUser,
    database: Database,
) -> ProgressResponse:
    user_id = user.id
    with (
        update_guard.claim((user_id, problem_id)),
        service_errors(database, "update_progress", user_id, NOT_FOUND),
    ):
        item = update_progress(database, user, problem_id, payload)
        if item is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_FOUND)
        return ProgressResponse.model_validate(item)
