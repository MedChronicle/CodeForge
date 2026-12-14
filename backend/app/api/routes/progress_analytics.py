"""Analytics routes: the signed-in user's dashboard."""

from __future__ import annotations

from hashlib import sha256
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_database
from backend.app.api.routes.errors import service_errors
from backend.app.models.user import User
from backend.app.schemas.progress import AnalyticsResponse
from backend.app.services.analytics_service import build_analytics

CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_database)]

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _etag_matches(header: str | None, etag: str) -> bool:
    """Weak comparison against an If-None-Match header."""
    if not header:
        return False
    tags = {tag.strip().removeprefix("W/") for tag in header.split(",")}
    return "*" in tags or etag.removeprefix("W/") in tags


@router.get(
    "/dashboard",
    response_model=AnalyticsResponse,
    summary="Get the user's analytics dashboard",
    responses={
        304: {"description": "Dashboard unchanged"},
        503: {"description": "Database unavailable"},
    },
)
def dashboard(
    response: Response,
    user: CurrentUser,
    database: Database,
    if_none_match: Annotated[str | None, Header()] = None,
) -> AnalyticsResponse | Response:
    user_id = user.id
    with service_errors(database, "build_analytics", user_id):
        analytics = AnalyticsResponse(**build_analytics(database, user_id))

    digest = sha256(analytics.model_dump_json().encode()).hexdigest()[:32]
    etag = f'W/"{digest}"'
    # private + no-cache: browser may store it but must revalidate every time
    headers = {"ETag": etag, "Cache-Control": "private, no-cache", "Vary": "Authorization, Cookie"}

    if _etag_matches(if_none_match, etag):
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)

    response.headers.update(headers)
    return analytics
