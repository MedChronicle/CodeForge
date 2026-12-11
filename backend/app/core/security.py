from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Any, Literal
from uuid import uuid4

import bcrypt
import jwt

from backend.app.core.config import get_settings

ALGORITHM = "HS256"
BCRYPT_ROUNDS = 12
BCRYPT_MAX_BYTES = 72
LEEWAY_SECONDS = 10  # tolerated clock difference between servers

TokenType = Literal["access", "refresh"]
REQUIRED_CLAIMS = ["sub", "type", "iat", "exp", "jti"]


def hash_password(password: str) -> str:
    encoded = password.encode("utf-8")
    # bcrypt 5 raises an unclear error here, so fail early with a clear one
    if len(encoded) > BCRYPT_MAX_BYTES:
        raise ValueError(f"Password must be at most {BCRYPT_MAX_BYTES} bytes long")
    return bcrypt.hashpw(encoded, bcrypt.gensalt(rounds=BCRYPT_ROUNDS)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        # Over-long password or a malformed stored hash
        return False


@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    return hash_password("not-a-real-password")


def verify_password_or_dummy(password: str, password_hash: str | None) -> bool:
    """Use in login: when the email is unknown, still do the slow hash check,
    so response time doesn't reveal which emails are registered."""
    if password_hash is None:
        verify_password(password, _dummy_hash())
        return False
    return verify_password(password, password_hash)


def create_token(
    subject: str,
    token_type: TokenType,
    expires_delta: timedelta,
    jti: str | None = None,
) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": subject,
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
        "jti": jti or uuid4().hex,
    }
    return jwt.encode(payload, get_settings().secret_key, algorithm=ALGORITHM)


def create_access_token(subject: str) -> str:
    settings = get_settings()
    return create_token(subject, "access", timedelta(minutes=settings.access_token_expire_minutes))


def create_refresh_token(subject: str) -> tuple[str, datetime, str]:
    settings = get_settings()
    lifetime = timedelta(days=settings.refresh_token_expire_days)
    jti = uuid4().hex
    token = create_token(subject, "refresh", lifetime, jti=jti)
    return token, datetime.now(UTC) + lifetime, jti


def decode_token(token: str, expected_type: TokenType = "access") -> dict[str, Any]:
    payload = jwt.decode(
        token,
        get_settings().secret_key,
        algorithms=[ALGORITHM],
        options={"require": REQUIRED_CLAIMS},
        leeway=LEEWAY_SECONDS,
    )
    if payload["type"] != expected_type:
        raise jwt.InvalidTokenError("Invalid token type")
    return payload
