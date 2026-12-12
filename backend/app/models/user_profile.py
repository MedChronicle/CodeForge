import uuid
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, CheckConstraint, ForeignKey, Integer, String, Uuid, false, text
from sqlalchemy.ext.mutable import MutableDict, MutableList
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.user import User


class UserProfile(TimestampMixin, Base):
    __tablename__ = "user_profiles"
    __table_args__ = (
        # Same ranges as the OnboardingRequest schema
        CheckConstraint("timeline_days BETWEEN 30 AND 365", name="ck_user_profiles_timeline_days"),
        CheckConstraint("daily_minutes BETWEEN 15 AND 480", name="ck_user_profiles_daily_minutes"),
        CheckConstraint("xp >= 0", name="ck_user_profiles_xp"),
        CheckConstraint("level >= 1", name="ck_user_profiles_level"),
        CheckConstraint(
            "current_streak >= 0 AND longest_streak >= current_streak",
            name="ck_user_profiles_streaks",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    experience_level: Mapped[str] = mapped_column(
        String(30), default="beginner", server_default="beginner", nullable=False
    )
    goal: Mapped[str] = mapped_column(
        String(40), default="placements", server_default="placements", nullable=False
    )
    timeline_days: Mapped[int] = mapped_column(Integer, default=90, server_default="90", nullable=False)
    daily_minutes: Mapped[int] = mapped_column(Integer, default=60, server_default="60", nullable=False)

    # MutableList/MutableDict make SQLAlchemy notice changes made in place,
    # such as profile.mastery["arrays"] = 0.4. Plain JSON columns miss those.
    preferred_languages: Mapped[list[str]] = mapped_column(
        MutableList.as_mutable(JSON), default=list, server_default=text("'[]'"), nullable=False
    )
    self_ratings: Mapped[dict[str, float]] = mapped_column(
        MutableDict.as_mutable(JSON), default=dict, server_default=text("'{}'"), nullable=False
    )
    mastery: Mapped[dict[str, float]] = mapped_column(
        MutableDict.as_mutable(JSON), default=dict, server_default=text("'{}'"), nullable=False
    )

    xp: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    level: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    current_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    longest_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    last_activity_date: Mapped[str | None] = mapped_column(String(10), nullable=True)  # "YYYY-MM-DD"
    onboarding_complete: Mapped[bool] = mapped_column(default=False, server_default=false(), nullable=False)
    settings: Mapped[dict[str, Any]] = mapped_column(
        MutableDict.as_mutable(JSON), default=dict, server_default=text("'{}'"), nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="profile")

    def __repr__(self) -> str:
        return f"<UserProfile user_id={self.user_id} level={self.level} xp={self.xp}>"
