"""Sheet routes: fetch the active sheet and generate a new one."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Lock
from time import perf_counter
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_database
from backend.app.api.routes.serializers import sheet_response
from backend.app.models.user import User
from backend.app.schemas.sheet import SheetGenerateRequest, SheetResponse
from backend.app.services.sheet_service import generate_sheet, get_active_sheet

logger = logging.getLogger(__name__)

CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_database)]

router = APIRouter(prefix="/sheet", tags=["sheet"])


class InFlightGuard:
    """Rejects overlapping work for the same key (per process only)."""

    def __init__(self) -> None:
        self._active: set[Any] = set()
        self._lock = Lock()

    @contextmanager
    def claim(self, key: Any) -> Iterator[None]:
        with self._lock:
            if key in self._active:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A sheet is already being generated.",
                    headers={"Retry-After": "2"},
                )
            self._active.add(key)
        try:
            yield
        finally:
            with self._lock:
                self._active.discard(key)


generation_guard = InFlightGuard()


@contextmanager
def service_errors(database: Session, action: str, user_id: Any) -> Iterator[None]:
    """Translate service failures into clean HTTP errors, then log timing."""
    started = perf_counter()
    try:
        yield
    except HTTPException:
        raise
    except ValueError as exc:
        database.rollback()
        logger.warning("%s rejected for user=%s: %s", action, user_id, exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except IntegrityError as exc:
        database.rollback()
        logger.warning("%s conflict for user=%s", action, user_id, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The request conflicts with existing data.",
        ) from exc
    except SQLAlchemyError as exc:
        database.rollback()
        logger.exception("%s database failure for user=%s", action, user_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database temporarily unavailable.",
        ) from exc
    else:
        elapsed_ms = (perf_counter() - started) * 1000
        logger.info("%s ok user=%s duration_ms=%.1f", action, user_id, elapsed_ms)


@router.get(
    "/active",
    response_model=SheetResponse,
    summary="Get the active sheet",
    responses={404: {"description": "No active sheet"}},
)
def active_sheet(
    response: Response,
    user: CurrentUser,
    database: Database,
) -> SheetResponse:
    user_id = user.id  # read before any rollback expires the object
    with service_errors(database, "get_active_sheet", user_id):
        sheet = get_active_sheet(database, user_id)
        if sheet is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active sheet found.",
            )
        response.headers["Cache-Control"] = "no-store"
        return sheet_response(sheet)


@router.post(
    "/generate",
    response_model=SheetResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate a new sheet",
    responses={
        409: {"description": "Generation in progress or data conflict"},
        422: {"description": "Invalid generation request"},
        503: {"description": "Database unavailable"},
    },
)
def create_sheet(
    payload: SheetGenerateRequest,
    response: Response,
    user: CurrentUser,
    database: Database,
) -> SheetResponse:
    user_id = user.id
    with generation_guard.claim(user_id), service_errors(database, "generate_sheet", user_id):
        sheet = generate_sheet(database, user_id, payload)
        response.headers["Location"] = str(router.url_path_for("active_sheet"))
        response.headers["Cache-Control"] = "no-store"
        return sheet_response(sheet)
