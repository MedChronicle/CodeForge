"""Authentication routes: register, login, token refresh, logout and current user."""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from backend.app.api.deps import get_current_user, get_database
from backend.app.core.exceptions import DomainError
from backend.app.models.user import User
from backend.app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from backend.app.schemas.common import MessageResponse
from backend.app.services.auth_service import (
    authenticate_user,
    issue_tokens,
    register_user,
    revoke_refresh_token,
    rotate_refresh_token,
)
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


def _no_store(response: Response) -> None:
    """Tokens must never be cached by browsers, proxies or CDNs."""
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


router = APIRouter(
    prefix="/auth",
    tags=["auth"],
    dependencies=[Depends(_no_store)],
)

DB = Annotated[Session, Depends(get_database)]
CurrentUser = Annotated[User, Depends(get_current_user)]

_UNAUTHORIZED = {status.HTTP_401_UNAUTHORIZED: {"description": "Invalid or expired credentials"}}
_CONFLICT = {status.HTTP_409_CONFLICT: {"description": "Account already exists"}}


def _token_response(user: User, access: str, refresh: str) -> TokenResponse:
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        user=UserResponse.model_validate(user),
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an account and sign in",
    responses=_CONFLICT,
)
def register(payload: RegisterRequest, database: DB) -> TokenResponse:
    user = register_user(database, payload)
    access, refresh = issue_tokens(database, user)
    return _token_response(user, access, refresh)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Exchange credentials for tokens",
    responses=_UNAUTHORIZED,
)
def login(payload: LoginRequest, database: DB) -> TokenResponse:
    user = authenticate_user(database, payload)
    access, refresh = issue_tokens(database, user)
    return _token_response(user, access, refresh)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Rotate a refresh token for a new token pair",
    responses=_UNAUTHORIZED,
)
def refresh(payload: RefreshRequest, database: DB) -> TokenResponse:
    user, access, new_refresh = rotate_refresh_token(database, payload.refresh_token)
    return _token_response(user, access, new_refresh)


@router.post(
    "/logout",
    response_model=MessageResponse,
    summary="Revoke a refresh token (idempotent)",
)
def logout(payload: RefreshRequest, database: DB) -> MessageResponse:
    """
    Logging out with an already-revoked or unknown token still succeeds, so a
    client can always clear its local session without handling an error.
    """
    try:
        revoke_refresh_token(database, payload.refresh_token)
    except DomainError:
        logger.info("Logout called with an invalid or already revoked refresh token")
    return MessageResponse(message="Signed out")


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Return the authenticated user",
    responses=_UNAUTHORIZED,
)
def me(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)
