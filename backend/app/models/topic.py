import uuid
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, Index, Integer, JSON, String, Text, Uuid, text, true
from sqlalchemy.ext.mutable import MutableList
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.problem import Problem
    from backend.app.models.resource import Resource


class Topic(TimestampMixin, Base):
    __tablename__ = "topics"
    __table_args__ = (
        CheckConstraint("length(slug) >= 2", name="ck_topics_slug_length"),
        CheckConstraint("length(name) >= 2", name="ck_topics_name_length"),
        CheckConstraint("order_index >= 0", name="ck_topics_order_index"),
        # Speeds up the usual "active topics in display order" query
        Index("ix_topics_active_order", "is_active", "order_index"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    order_index: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    # MutableList makes in-place changes (topic.prerequisites.append(...)) get saved
    prerequisites: Mapped[list[str]] = mapped_column(
        MutableList.as_mutable(JSON), default=list, server_default=text("'[]'"), nullable=False
    )
    notes_markdown: Mapped[str] = mapped_column(Text, default="", server_default="", nullable=False)
    color: Mapped[str] = mapped_column(
        String(20), default="#8b5cf6", server_default="#8b5cf6", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )

    problems: Mapped[list["Problem"]] = relationship(
        back_populates="topic", cascade="all, delete-orphan"
    )
    resources: Mapped[list["Resource"]] = relationship(
        back_populates="topic", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"<Topic slug={self.slug!r} active={self.is_active}>"
