import logging
from collections.abc import Generator
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import decode_token
from backend.app.models.user import User

logger = logging.getLogger(__name__)

# Tells clients which login scheme to use, as the HTTP rules expect for 401 responses
UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}

bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Paste the access_token returned by the login route",
)


def get_database() -> Generator[Session, None, None]:
    yield from get_db()


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail=detail, headers=UNAUTHORIZED_HEADERS
    )


def _user_id_from_token(token: str) -> UUID:
    """Raises jwt.InvalidTokenError or ValueError when the token isn't a valid access token."""
    payload = decode_token(token)
    return UUID(str(payload["sub"]))


def _find_active_user(database: Session, user_id: UUID) -> User | None:
    return database.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    database: Session = Depends(get_database),
) -> User:
    if credentials is None:
        raise _unauthorized("Authentication required")
    try:
        user_id = _user_id_from_token(credentials.credentials)
    except jwt.ExpiredSignatureError as exc:  # must come before InvalidTokenError
        raise _unauthorized("Access token expired") from exc
    except (ValueError, KeyError, jwt.InvalidTokenError) as exc:
        raise _unauthorized("Invalid access token") from exc

    user = _find_active_user(database, user_id)
    if user is None:
        raise _unauthorized("User account is unavailable")
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    database: Session = Depends(get_database),
) -> User | None:
    """Return the authenticated user when a valid bearer token is present, otherwise None."""
    if credentials is None:
        return None
    try:
        user_id = _user_id_from_token(credentials.credentials)
    except (ValueError, KeyError, jwt.InvalidTokenError):
        return None
    return _find_active_user(database, user_id)


def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin:
        logger.warning("Non-admin user %s tried to use an admin route", user.id)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required")
    return user


# Shorter ways to ask for these in route parameters
DbSession = Annotated[Session, Depends(get_database)]
CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
CurrentAdmin = Annotated[User, Depends(get_current_admin)]
