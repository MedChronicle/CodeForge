import datetime as dt
import uuid
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.problem import Problem
    from backend.app.models.user import User


class LearningSheet(TimestampMixin, Base):
    __tablename__ = "learning_sheets"
    __table_args__ = (
        # Same ranges as the SheetGenerateRequest schema
        CheckConstraint("timeline_days BETWEEN 30 AND 365", name="ck_learning_sheets_timeline_days"),
        CheckConstraint("daily_minutes BETWEEN 15 AND 480", name="ck_learning_sheets_daily_minutes"),
        CheckConstraint("length(goal) >= 3", name="ck_learning_sheets_goal_length"),
        # Speeds up "this user's active sheets"
        Index("ix_learning_sheets_user_active", "user_id", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    goal: Mapped[str] = mapped_column(String(40), nullable=False)
    timeline_days: Mapped[int] = mapped_column(Integer, nullable=False)
    daily_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    starts_on: Mapped[dt.date] = mapped_column(
        Date, default=dt.date.today, server_default=func.current_date(), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true(), nullable=False)

    user: Mapped["User"] = relationship(back_populates="sheets")
    # The database cascades deletes to days (ON DELETE CASCADE), so SQLAlchemy needn't load them
    days: Mapped[list["SheetDay"]] = relationship(
        back_populates="sheet",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="SheetDay.day_number",
    )

    def __repr__(self) -> str:
        return f"<LearningSheet id={self.id} title={self.title!r} active={self.is_active}>"


class SheetDay(TimestampMixin, Base):
    __tablename__ = "sheet_days"
    __table_args__ = (
        # A sheet can't have two "day 3" rows (this also indexes sheet_id)
        UniqueConstraint("sheet_id", "day_number", name="uq_sheet_days_sheet_day"),
        CheckConstraint("day_number >= 1", name="ck_sheet_days_day_number"),
        CheckConstraint("estimated_minutes >= 0", name="ck_sheet_days_estimated_minutes"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    sheet_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("learning_sheets.id", ondelete="CASCADE"), nullable=False
    )
    day_number: Mapped[int] = mapped_column(Integer, nullable=False)
    # Written as dt.date because the attribute name "date" would otherwise hide the type
    date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    focus_topic: Mapped[str] = mapped_column(String(80), nullable=False)
    estimated_minutes: Mapped[int] = mapped_column(Integer, nullable=False)

    sheet: Mapped["LearningSheet"] = relationship(back_populates="days")
    items: Mapped[list["SheetItem"]] = relationship(
        back_populates="day",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="SheetItem.position",
    )

    def __repr__(self) -> str:
        return f"<SheetDay sheet_id={self.sheet_id} day={self.day_number}>"


class SheetItem(TimestampMixin, Base):
    __tablename__ = "sheet_items"
    __table_args__ = (
        # Two items can't share a slot in the same day (this also indexes day_id)
        UniqueConstraint("day_id", "position", name="uq_sheet_items_day_position"),
        CheckConstraint("position >= 0", name="ck_sheet_items_position"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    day_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sheet_days.id", ondelete="CASCADE"), nullable=False
    )
    problem_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("problems.id", ondelete="CASCADE"), index=True, nullable=False
    )
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)

    day: Mapped["SheetDay"] = relationship(back_populates="items")
    problem: Mapped["Problem"] = relationship(back_populates="sheet_items")

    def __repr__(self) -> str:
        return f"<SheetItem day_id={self.day_id} position={self.position}>"
