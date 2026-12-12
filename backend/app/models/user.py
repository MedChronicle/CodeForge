import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, String, Uuid, false, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.progress import UserProblemProgress
    from backend.app.models.refresh_token import RefreshToken
    from backend.app.models.sheet import LearningSheet
    from backend.app.models.user_profile import UserProfile


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        # Matches the signup schema, which lowercases emails
        CheckConstraint("email = lower(email)", name="ck_users_email_lowercase"),
        CheckConstraint("length(display_name) >= 2", name="ck_users_display_name_length"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    is_admin: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # The profile's foreign key has ON DELETE CASCADE, so the database can remove it
    # without SQLAlchemy loading it first (passive_deletes).
    profile: Mapped["UserProfile | None"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )
    progress: Mapped[list["UserProblemProgress"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    sheets: Mapped[list["LearningSheet"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    refresh_tokens: Mapped[list["RefreshToken"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    def record_login(self) -> None:
        self.last_login_at = datetime.now(UTC)

    def __repr__(self) -> str:
        # Never include password_hash here, so it can't end up in logs
        return f"<User id={self.id} email={self.email!r} admin={self.is_admin}>"
