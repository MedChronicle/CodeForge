import enum
import re
import uuid
from typing import TYPE_CHECKING
from urllib.parse import urlparse

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from backend.app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.app.models.topic import Topic

_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class Difficulty(str, enum.Enum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


def _normalize_list(values: list[str]) -> list[str]:
    """Trim, lowercase, drop empties and de-duplicate while preserving order."""
    return list(dict.fromkeys(v.strip().lower() for v in values if v and v.strip()))


class Problem(TimestampMixin, Base):
    __tablename__ = "problems"
    __table_args__ = (
        CheckConstraint("estimated_minutes > 0", name="ck_problems_estimated_minutes_positive"),
        CheckConstraint(
            "popularity_score >= 0 AND popularity_score <= 1",
            name="ck_problems_popularity_range",
        ),
        CheckConstraint("acceptance_rate IS NULL OR (acceptance_rate >= 0 AND acceptance_rate <= 100)",
                        name="ck_problems_acceptance_rate_range"),
        Index("ix_problems_topic_difficulty", "topic_id", "difficulty"),
        Index("ix_problems_active_popularity", "is_active", "popularity_score"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), index=True, nullable=False
    )
    slug: Mapped[str] = mapped_column(String(140), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    difficulty: Mapped[Difficulty] = mapped_column(
        Enum(Difficulty, native_enum=False, length=20, validate_strings=True),
        index=True,
        nullable=False,
    )
    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    companies: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    external_url: Mapped[str] = mapped_column(String(500), nullable=False)
    estimated_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    prerequisites: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    starter_templates: Mapped[dict[str, str]] = mapped_column(JSON, default=dict, nullable=False)
    approach_explanations: Mapped[dict[str, str]] = mapped_column(JSON, default=dict, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    popularity_score: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    acceptance_rate: Mapped[float | None] = mapped_column(Float, nullable=True)

    topic: Mapped["Topic"] = relationship("Topic", back_populates="problems")
    progress = relationship(
        "UserProblemProgress",
        back_populates="problem",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    sheet_items = relationship(
        "SheetItem",
        back_populates="problem",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    # ---- validation ----
    @validates("slug")
    def _validate_slug(self, _key: str, value: str) -> str:
        value = value.strip().lower()
        if not _SLUG_RE.fullmatch(value):
            raise ValueError("slug must be lowercase alphanumeric words separated by hyphens")
        return value

    @validates("title")
    def _validate_title(self, _key: str, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title must not be empty")
        return value

    @validates("external_url")
    def _validate_url(self, _key: str, value: str) -> str:
        value = value.strip()
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("external_url must be a valid http(s) URL")
        return value

    @validates("tags", "companies", "prerequisites")
    def _normalize_lists(self, _key: str, value: list[str]) -> list[str]:
        return _normalize_list(value)

    @validates("starter_templates", "approach_explanations")
    def _normalize_language_maps(self, _key: str, value: dict[str, str]) -> dict[str, str]:
        # keys are language identifiers (python, java, ...): keep them lowercase
        return {k.strip().lower(): v for k, v in value.items() if k and k.strip()}

    # ---- derived helpers ----
    @property
    def languages(self) -> list[str]:
        """Languages for which a starter template exists."""
        return sorted(self.starter_templates)

    @property
    def domain(self) -> str:
        return urlparse(self.external_url).netloc.lower().removeprefix("www.")

    def has_tag(self, tag: str) -> bool:
        return tag.strip().lower() in self.tags

    def asked_by(self, company: str) -> bool:
        return company.strip().lower() in self.companies

    def starter_for(self, language: str) -> str | None:
        return self.starter_templates.get(language.strip().lower())

    def approach_for(self, language: str) -> str | None:
        return self.approach_explanations.get(language.strip().lower())

    def __repr__(self) -> str:
        diff = self.difficulty.value if self.difficulty else None
        return f"<Problem slug={self.slug!r} difficulty={diff}>"
