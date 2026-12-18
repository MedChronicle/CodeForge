import enum
import uuid
from typing import TYPE_CHECKING
from urllib.parse import urlparse

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Enum,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.topic import Topic


class ResourceKind(str, enum.Enum):
    VIDEO = "video"
    ARTICLE = "article"
    COURSE = "course"
    BOOK = "book"
    DOCUMENTATION = "documentation"
    PODCAST = "podcast"


class ResourceDifficulty(str, enum.Enum):
    BEGINNER = "beginner"
    INTERMEDIATE = "intermediate"
    ADVANCED = "advanced"


class Resource(TimestampMixin, Base):
    __tablename__ = "resources"
    __table_args__ = (
        UniqueConstraint("topic_id", "url", name="uq_resources_topic_url"),
        CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name="ck_resources_duration_non_negative",
        ),
        CheckConstraint("position >= 0", name="ck_resources_position_non_negative"),
        Index("ix_resources_topic_position", "topic_id", "position"),
        Index("ix_resources_topic_kind", "topic_id", "kind"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), index=True, nullable=False
    )

    title: Mapped[str] = mapped_column(String(180), nullable=False)
    channel: Mapped[str] = mapped_column(String(120), nullable=False)
    url: Mapped[str] = mapped_column(String(500), nullable=False)
    kind: Mapped[ResourceKind] = mapped_column(
        Enum(ResourceKind, native_enum=False, length=30, validate_strings=True),
        default=ResourceKind.VIDEO,
        nullable=False,
    )
    difficulty: Mapped[ResourceDifficulty | None] = mapped_column(
        Enum(ResourceDifficulty, native_enum=False, length=20, validate_strings=True),
        nullable=True,
    )
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    language: Mapped[str] = mapped_column(String(10), default="en", nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    topic: Mapped["Topic"] = relationship("Topic", back_populates="resources")

    # ---- validation ----
    @validates("url")
    def _validate_url(self, _key: str, value: str) -> str:
        value = value.strip()
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("url must be a valid http(s) URL")
        return value

    @validates("title", "channel")
    def _strip_text(self, _key: str, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError(f"{_key} must not be empty")
        return value

    @validates("tags")
    def _normalize_tags(self, _key: str, value: list[str]) -> list[str]:
        # lowercase, trim, de-duplicate while preserving order
        return list(dict.fromkeys(t.strip().lower() for t in value if t and t.strip()))

    # ---- derived helpers ----
    @property
    def domain(self) -> str:
        return urlparse(self.url).netloc.lower().removeprefix("www.")

    @property
    def is_youtube(self) -> bool:
        return self.domain in {"youtube.com", "youtu.be", "m.youtube.com"}

    @property
    def duration_display(self) -> str | None:
        if self.duration_seconds is None:
            return None
        h, rem = divmod(self.duration_seconds, 3600)
        m, s = divmod(rem, 60)
        return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"

    def __repr__(self) -> str:
        return f"<Resource id={self.id} kind={self.kind.value if self.kind else None} title={self.title!r}>"
