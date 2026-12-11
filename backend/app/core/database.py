import logging
from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.core.config import get_settings

logger = logging.getLogger(__name__)

settings = get_settings()

IS_SQLITE = settings.database_url.startswith("sqlite")
IS_SQLITE_MEMORY = IS_SQLITE and (
    ":memory:" in settings.database_url or settings.database_url.rstrip("/") in {"sqlite:", "sqlite://"}
)

engine_options: dict[str, Any] = {"pool_pre_ping": True}

if IS_SQLITE:
    engine_options["connect_args"] = {"check_same_thread": False}
    if IS_SQLITE_MEMORY:
        # One shared connection, so every session sees the same in-memory database
        engine_options["poolclass"] = StaticPool
else:
    engine_options.update(
        pool_size=10,        # connections kept open
        max_overflow=20,     # extra connections allowed during spikes
        pool_timeout=30,     # seconds to wait for a free connection
        pool_recycle=1800,   # replace connections after 30 minutes
    )

engine = create_engine(settings.database_url, **engine_options)


if IS_SQLITE:

    @event.listens_for(Engine, "connect")
    def _configure_sqlite(dbapi_connection, _record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")   # SQLite ignores foreign keys by default
        cursor.execute("PRAGMA busy_timeout=5000")  # wait up to 5s instead of "database is locked"
        if not IS_SQLITE_MEMORY:
            cursor.execute("PRAGMA journal_mode=WAL")    # readers don't block the writer
            cursor.execute("PRAGMA synchronous=NORMAL")  # safe with WAL, and faster
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """Yield a request-scoped session. Unfinished changes are rolled back on errors."""
    database = SessionLocal()
    try:
        yield database
    except Exception:
        database.rollback()
        raise
    finally:
        database.close()


@contextmanager
def session_scope() -> Generator[Session, None, None]:
    """For scripts and background jobs: commits on success, rolls back on errors."""
    database = SessionLocal()
    try:
        yield database
        database.commit()
    except Exception:
        database.rollback()
        raise
    finally:
        database.close()


def check_database() -> bool:
    """For a /health route: True when the database answers a simple query."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError:
        logger.exception("Database health check failed")
        return False


def dispose_engine() -> None:
    """Close all pooled connections. Call this when the app shuts down."""
    engine.dispose()


def init_db() -> None:
    """Create all tables for local development.

    Production deployments can replace this with Alembic migrations without
    changing the model layer.
    """
    from backend.app.models.base import Base
    from backend.app.models import problem, progress, refresh_token, resource, sheet, topic, user, user_profile

    _ = (problem, progress, refresh_token, resource, sheet, topic, user, user_profile)
    Base.metadata.create_all(bind=engine)
