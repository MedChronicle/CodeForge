import enum
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    String,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.user import User


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_aware(value: datetime) -> datetime:
    """Some backends (e.g. SQLite) return naive datetimes; treat them as UTC."""
    return value if value.tzinfo else value.replace(tzinfo=UTC)


class RevocationReason(str, enum.Enum):
    LOGOUT = "logout"
    ROTATED = "rotated"
    REUSE_DETECTED = "reuse_detected"
    PASSWORD_CHANGED = "password_changed"
    ADMIN = "admin"
    EXPIRED = "expired"


class RefreshToken(TimestampMixin, Base):
    __tablename__ = "refresh_tokens"
    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="ck_refresh_tokens_expiry_after_creation"),
        Index("ix_refresh_tokens_user_active", "user_id", "revoked", "expires_at"),
        Index("ix_refresh_tokens_expires_at", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_jti: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)

    # All tokens descended from one login share a family. If an already-rotated
    # token is presented again (theft signal), the whole family is revoked.
    family_id: Mapped[uuid.UUID] = mapped_column(Uuid, default=uuid.uuid4, index=True, nullable=False)
    replaced_by_jti: Mapped[str | None] = mapped_column(String(64), nullable=True)

    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_reason: Mapped[RevocationReason | None] = mapped_column(
        Enum(RevocationReason, native_enum=False, length=30, validate_strings=True),
        nullable=True,
    )

    # Session metadata (useful for "active devices" screens and audit)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(45), nullable=True)  # fits IPv6

    user: Mapped["User"] = relationship("User", back_populates="refresh_tokens")

    # ---- validation ----
    @validates("token_jti")
    def _validate_jti(self, _key: str, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("token_jti must not be empty")
        return value

    @validates("user_agent")
    def _truncate_user_agent(self, _key: str, value: str | None) -> str | None:
        return value[:300] if value else value

    # ---- state ----
    @property
    def is_expired(self) -> bool:
        return _as_aware(self.expires_at) <= _utcnow()

    @property
    def is_active(self) -> bool:
        return not self.revoked and not self.is_expired

    @property
    def was_rotated(self) -> bool:
        return self.replaced_by_jti is not None

    @property
    def seconds_until_expiry(self) -> int:
        return max(0, int((_as_aware(self.expires_at) - _utcnow()).total_seconds()))

    # ---- actions ----
    def touch(self) -> None:
        self.last_used_at = _utcnow()

    def revoke(self, reason: RevocationReason = RevocationReason.LOGOUT) -> None:
        if self.revoked:
            return  # keep the original revocation time and reason
        self.revoked = True
        self.revoked_at = _utcnow()
        self.revoked_reason = reason

    def rotate(
        self,
        new_jti: str,
        new_expires_at: datetime,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> "RefreshToken":
        """Revoke this token and return its successor in the same family.

        The caller is responsible for adding the returned token to the session.
        """
        if not self.is_active:
            raise ValueError("cannot rotate an inactive refresh token")
        self.touch()
        self.replaced_by_jti = new_jti
        self.revoke(RevocationReason.ROTATED)
        return RefreshToken(
            user_id=self.user_id,
            token_jti=new_jti,
            family_id=self.family_id,
            expires_at=new_expires_at,
            user_agent=user_agent if user_agent is not None else self.user_agent,
            ip_address=ip_address if ip_address is not None else self.ip_address,
        )

    def __repr__(self) -> str:
        return (
            f"<RefreshToken jti={self.token_jti[:8]}… user={self.user_id} "
            f"active={self.is_active}>"
        )
