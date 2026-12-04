import logging
from datetime import UTC, datetime
from functools import lru_cache
from uuid import UUID

import jwt
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.exceptions import AuthenticationError, DomainError
from backend.app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from backend.app.models.refresh_token import RefreshToken
from backend.app.models.user import User
from backend.app.models.user_profile import UserProfile
from backend.app.schemas.auth import LoginRequest, RegisterRequest

logger = logging.getLogger(__name__)

EMAIL_TAKEN = "An account with this email already exists"


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _find_by_email(database: Session, email: str) -> User | None:
    return database.scalar(select(User).where(User.email == email))


@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    """Hash checked for unknown emails, so response time reveals less."""
    return hash_password("not-a-real-password")


def register_user(database: Session, payload: RegisterRequest) -> User:
    email = _normalize_email(payload.email)
    if _find_by_email(database, email) is not None:
        raise DomainError(EMAIL_TAKEN, 409)

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name.strip(),
    )
    try:
        database.add(user)
        database.flush()
        database.add(UserProfile(user_id=user.id))
        database.commit()
    except IntegrityError as exc:
        database.rollback()
        # Report 409 only if another request really did take the email.
        if _find_by_email(database, email) is not None:
            raise DomainError(EMAIL_TAKEN, 409) from exc
        raise
    database.refresh(user)
    return user


def authenticate_user(database: Session, payload: LoginRequest) -> User:
    user = _find_by_email(database, _normalize_email(payload.email))
    stored_hash = user.password_hash if user is not None else _dummy_hash()
    password_ok = verify_password(payload.password, stored_hash)
    if user is None or not password_ok:
        raise AuthenticationError("Invalid email or password")
    if not user.is_active:
        raise AuthenticationError("This account is disabled")
    user.last_login_at = datetime.now(UTC)
    database.commit()
    return user


def _add_tokens(database: Session, user: User) -> tuple[str, str]:
    """Create a token pair and stage the refresh record. The caller commits."""
    access = create_access_token(str(user.id))
    refresh, expires_at, jti = create_refresh_token(str(user.id))
    database.add(RefreshToken(user_id=user.id, token_jti=jti, expires_at=expires_at))
    return access, refresh


def issue_tokens(database: Session, user: User) -> tuple[str, str]:
    tokens = _add_tokens(database, user)
    database.commit()
    return tokens


def _read_refresh_token(token: str) -> tuple[UUID, str]:
    try:
        payload = decode_token(token, expected_type="refresh")
        return UUID(str(payload["sub"])), str(payload["jti"])
    except (ValueError, KeyError, jwt.InvalidTokenError) as exc:
        raise AuthenticationError("Invalid refresh token") from exc


def rotate_refresh_token(database: Session, token: str) -> tuple[User, str, str]:
    """Swap a refresh token for a new pair. Each token works only once."""
    user_id, jti = _read_refresh_token(token)
    owned = (RefreshToken.token_jti == jti, RefreshToken.user_id == user_id)
    try:
        # Check and revoke in one statement, so only one request can win.
        claimed = database.execute(
            update(RefreshToken)
            .where(
                *owned,
                RefreshToken.revoked.is_(False),
                RefreshToken.expires_at > datetime.now(UTC),
            )
            .values(revoked=True)
            .execution_options(synchronize_session=False)
        ).rowcount

        if claimed != 1:
            if database.scalar(select(RefreshToken.revoked).where(*owned)):
                # A used token came back, possibly stolen: end every session.
                database.execute(
                    update(RefreshToken)
                    .where(RefreshToken.user_id == user_id)
                    .values(revoked=True)
                )
                database.commit()
                logger.warning("Refresh token reuse for user_id=%s", user_id)
            raise AuthenticationError("Refresh token has expired or been revoked")

        user = database.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
        if user is None:
            raise AuthenticationError("User account is unavailable")

        access, refresh = _add_tokens(database, user)
        database.commit()  # Old token revoked and new one saved together.
    except Exception:
        database.rollback()
        raise
    return user, access, refresh


def revoke_refresh_token(database: Session, token: str) -> None:
    _, jti = _read_refresh_token(token)
    database.execute(
        update(RefreshToken).where(RefreshToken.token_jti == jti).values(revoked=True)
    )
    database.commit()
