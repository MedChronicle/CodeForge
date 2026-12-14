from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Lock
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_database
from backend.app.api.routes.serializers import problem_response
from backend.app.models.user import User
from backend.app.schemas.revision import ReviewRequest, RevisionItemResponse
from backend.app.services.revision_service import due_revisions, review_progress

logger = logging.getLogger(__name__)

CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_database)]

router = APIRouter(prefix="/revision", tags=["revision"])

_reviews_in_flight: set[tuple[Any, UUID]] = set()
_reviews_lock = Lock()


@contextmanager
def single_review(user_id: Any, progress_id: UUID) -> Iterator[None]:
    """Block a double-submit of the same review (per process only)."""
    key = (user_id, progress_id)
    with _reviews_lock:
        if key in _reviews_in_flight:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "This review is already being saved."
            )
        _reviews_in_flight.add(key)
    try:
        yield
    finally:
        with _reviews_lock:
            _reviews_in_flight.discard(key)


@contextmanager
def service_errors(database: Session, action: str, user_id: Any) -> Iterator[None]:
    """Roll back and translate service failures into HTTP errors."""
    try:
        yield
    except HTTPException:
        raise
    except LookupError as exc:
        database.rollback()
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Revision item not found.") from exc
    except ValueError as exc:
        database.rollback()
        logger.warning("%s rejected user=%s: %s", action, user_id, exc)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    except IntegrityError as exc:
        database.rollback()
        logger.warning("%s conflict user=%s", action, user_id, exc_info=True)
        raise HTTPException(status.HTTP_409_CONFLICT, "Conflicting update.") from exc
    except SQLAlchemyError as exc:
        database.rollback()
        logger.exception("%s database failure user=%s", action, user_id)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Database temporarily unavailable."
        ) from exc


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
    with service_errors(database, "due_revisions", user_id):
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
    with single_review(user_id, progress_id), service_errors(database, "review_progress", user_id):
        item = review_progress(database, user_id, progress_id, payload)
        if item is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Revision item not found.")
        return revision_response(item)
