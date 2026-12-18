import enum
import uuid
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.problem import Problem
    from backend.app.models.user import User

MIN_EASE_FACTOR = 1.3
DEFAULT_EASE_FACTOR = 2.5
MAX_REVIEW_HISTORY = 100


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ProgressStatus(str, enum.Enum):
    TODO = "todo"
    IN_PROGRESS = "in_progress"
    SOLVED = "solved"
    REVISIT = "revisit"


class UserProblemProgress(TimestampMixin, Base):
    __tablename__ = "user_problem_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "problem_id", name="uq_user_problem_progress"),
        CheckConstraint("attempts >= 0", name="ck_progress_attempts_non_negative"),
        CheckConstraint("hints_used >= 0", name="ck_progress_hints_non_negative"),
        CheckConstraint("total_time_seconds >= 0", name="ck_progress_time_non_negative"),
        CheckConstraint("last_score >= 0 AND last_score <= 1", name="ck_progress_score_range"),
        CheckConstraint("ease_factor >= 1.3", name="ck_progress_ease_min"),
        CheckConstraint("interval_days >= 0", name="ck_progress_interval_non_negative"),
        CheckConstraint("repetition >= 0", name="ck_progress_repetition_non_negative"),
        Index("ix_progress_user_status", "user_id", "status"),
        Index("ix_progress_user_next_review", "user_id", "next_review_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    problem_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("problems.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[ProgressStatus] = mapped_column(
        Enum(ProgressStatus, native_enum=False, length=20, validate_strings=True),
        default=ProgressStatus.TODO,
        nullable=False,
    )
    notes: Mapped[str] = mapped_column(String(4000), default="", nullable=False)
    bookmarked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    hints_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_time_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    solved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Spaced repetition (SM-2)
    ease_factor: Mapped[float] = mapped_column(Float, default=DEFAULT_EASE_FACTOR, nullable=False)
    interval_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    repetition: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    next_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_history: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="progress")
    problem: Mapped["Problem"] = relationship("Problem", back_populates="progress")

    # ---- validation ----
    @validates("last_score")
    def _clamp_score(self, _key: str, value: float) -> float:
        return max(0.0, min(1.0, float(value)))

    @validates("attempts", "hints_used", "total_time_seconds", "interval_days", "repetition")
    def _non_negative(self, key: str, value: int) -> int:
        if value < 0:
            raise ValueError(f"{key} must be >= 0")
        return value

    @validates("ease_factor")
    def _clamp_ease(self, _key: str, value: float) -> float:
        return max(MIN_EASE_FACTOR, float(value))

    # ---- derived state ----
    @property
    def is_solved(self) -> bool:
        return self.status == ProgressStatus.SOLVED

    @property
    def is_due(self) -> bool:
        return self.next_review_at is not None and self.next_review_at <= _utcnow()

    @property
    def average_time_per_attempt(self) -> float | None:
        return self.total_time_seconds / self.attempts if self.attempts else None

    # ---- activity ----
    def record_attempt(self, time_spent_seconds: int = 0, hints_used: int = 0) -> None:
        """Log one attempt; moves a todo problem to in_progress."""
        self.attempts += 1
        self.total_time_seconds += max(0, time_spent_seconds)
        self.hints_used += max(0, hints_used)
        self.last_attempt_at = _utcnow()
        if self.status == ProgressStatus.TODO:
            self.status = ProgressStatus.IN_PROGRESS

    def mark_solved(self, score: float = 1.0) -> None:
        now = _utcnow()
        self.status = ProgressStatus.SOLVED
        self.last_score = score  # clamped by validator
        if self.solved_at is None:
            self.solved_at = now
        if self.next_review_at is None:
            self.next_review_at = now + timedelta(days=1)
            self.interval_days = 1

    def mark_revisit(self) -> None:
        self.status = ProgressStatus.REVISIT

    def toggle_bookmark(self) -> bool:
        self.bookmarked = not self.bookmarked
        return self.bookmarked

    def reset(self) -> None:
        """Wipe progress but keep notes and bookmark."""
        self.status = ProgressStatus.TODO
        self.attempts = self.hints_used = self.total_time_seconds = 0
        self.last_score = 0.0
        self.solved_at = self.last_attempt_at = self.next_review_at = None
        self.ease_factor = DEFAULT_EASE_FACTOR
        self.interval_days = self.repetition = 0
        self.review_history = []

    # ---- spaced repetition ----
    def apply_review(self, quality: int, now: datetime | None = None) -> datetime:
        """Apply an SM-2 review. quality: 0 (blackout) .. 5 (perfect recall).

        Returns the scheduled next review time.
        """
        if not 0 <= quality <= 5:
            raise ValueError("quality must be between 0 and 5")
        now = now or _utcnow()

        if quality < 3:
            self.repetition = 0
            self.interval_days = 1
        else:
            if self.repetition == 0:
                self.interval_days = 1
            elif self.repetition == 1:
                self.interval_days = 6
            else:
                self.interval_days = max(1, round(self.interval_days * self.ease_factor))
            self.repetition += 1

        delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)
        self.ease_factor = self.ease_factor + delta  # clamped by validator
        self.next_review_at = now + timedelta(days=self.interval_days)

        # JSON columns aren't mutation-tracked, so assign a new list.
        entry = {
            "at": now.isoformat(),
            "quality": quality,
            "interval_days": self.interval_days,
            "ease_factor": round(self.ease_factor, 3),
        }
        self.review_history = [*self.review_history, entry][-MAX_REVIEW_HISTORY:]

        if quality < 3 and self.status == ProgressStatus.SOLVED:
            self.status = ProgressStatus.REVISIT
        return self.next_review_at

    def __repr__(self) -> str:
        return (
            f"<UserProblemProgress user={self.user_id} problem={self.problem_id} "
            f"status={self.status.value if self.status else None}>"
        )
