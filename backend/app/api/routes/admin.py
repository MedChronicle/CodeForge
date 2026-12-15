"""Admin API routes: platform stats and CRUD for topics, problems and resources."""

from __future__ import annotations

import logging
from typing import Annotated, Any, TypeVar
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy.orm.interfaces import LoaderOption

from backend.app.api.deps import get_current_admin, get_database
from backend.app.api.routes.serializers import problem_response, resource_response, topic_response
from backend.app.core.exceptions import NotFoundError
from backend.app.models import LearningSheet, Problem, Resource, Topic, User
from backend.app.schemas.admin import AdminStatsResponse
from backend.app.schemas.problem import ProblemCreate, ProblemResponse, ProblemUpdate
from backend.app.schemas.resource import ResourceCreate, ResourceResponse, ResourceUpdate
from backend.app.schemas.topic import TopicCreate, TopicResponse, TopicUpdate

logger = logging.getLogger(__name__)

# Every route in this router requires an admin, so enforce it once at router level
# instead of threading an unused `_` parameter through each handler.
router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(get_current_admin)],
)

DB = Annotated[Session, Depends(get_database)]
ModelT = TypeVar("ModelT")

TOPIC_LOADERS: tuple[LoaderOption, ...] = (
    selectinload(Topic.problems),
    selectinload(Topic.resources),
)
PROBLEM_LOADERS: tuple[LoaderOption, ...] = (joinedload(Problem.topic),)
RESOURCE_LOADERS: tuple[LoaderOption, ...] = (joinedload(Resource.topic),)


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
def _fetch(
    database: Session,
    model: type[ModelT],
    entity_id: UUID,
    label: str,
    loaders: tuple[LoaderOption, ...] = (),
) -> ModelT:
    """Load one row by primary key (with eager loaders) or raise 404."""
    entity = database.scalar(select(model).where(model.id == entity_id).options(*loaders))  # type: ignore[attr-defined]
    if entity is None:
        raise NotFoundError(f"{label} not found")
    return entity


def _require_topic(database: Session, topic_id: UUID | None) -> None:
    """Fail early with a clear 404 when a payload references a missing topic."""
    if topic_id is not None and database.get(Topic, topic_id) is None:
        raise NotFoundError("Topic not found")


def _apply_patch(entity: Any, payload: Any) -> None:
    """
    Apply a partial update.

    Uses `exclude_unset` (not `exclude_none`) so clients can explicitly send
    `false`, `0`, `""` or `null` for nullable columns without being ignored.
    """
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(entity, key, value)


def _commit(database: Session) -> None:
    """Commit, rolling back and translating DB constraint errors into HTTP 409."""
    try:
        database.commit()
    except IntegrityError as exc:
        database.rollback()
        logger.warning("Integrity error during admin write: %s", exc.orig)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The change conflicts with existing data",
        ) from exc


def _create(database: Session, model: type[ModelT], data: dict[str, Any]) -> ModelT:
    entity = model(**data)
    database.add(entity)
    _commit(database)
    return entity


def _set_active(
    database: Session,
    model: type[ModelT],
    entity_id: UUID,
    label: str,
    active: bool,
) -> None:
    entity = _fetch(database, model, entity_id, label)
    entity.is_active = active  # type: ignore[attr-defined]
    _commit(database)


# --------------------------------------------------------------------------- #
# Stats
# --------------------------------------------------------------------------- #
@router.get("/stats", response_model=AdminStatsResponse)
def stats(database: DB) -> AdminStatsResponse:
    """All counters in a single round trip using scalar subqueries."""
    row = database.execute(
        select(
            select(func.count(User.id)).scalar_subquery().label("users"),
            select(func.count(Problem.id)).scalar_subquery().label("problems"),
            select(func.count(Topic.id)).scalar_subquery().label("topics"),
            select(func.count(Resource.id)).scalar_subquery().label("resources"),
            select(func.count(LearningSheet.id))
            .where(LearningSheet.is_active.is_(True))
            .scalar_subquery()
            .label("active_sheets"),
        )
    ).one()
    return AdminStatsResponse(**{key: value or 0 for key, value in row._mapping.items()})


# --------------------------------------------------------------------------- #
# Topics
# --------------------------------------------------------------------------- #
@router.post("/topics", response_model=TopicResponse, status_code=status.HTTP_201_CREATED)
def create_topic(payload: TopicCreate, database: DB) -> TopicResponse:
    topic = _create(database, Topic, payload.model_dump())
    return topic_response(_fetch(database, Topic, topic.id, "Topic", TOPIC_LOADERS))


@router.patch("/topics/{topic_id}", response_model=TopicResponse)
def update_topic(topic_id: UUID, payload: TopicUpdate, database: DB) -> TopicResponse:
    topic = _fetch(database, Topic, topic_id, "Topic", TOPIC_LOADERS)
    _apply_patch(topic, payload)
    _commit(database)
    return topic_response(_fetch(database, Topic, topic_id, "Topic", TOPIC_LOADERS))


@router.delete("/topics/{topic_id}")
def archive_topic(topic_id: UUID, database: DB) -> dict[str, str]:
    _set_active(database, Topic, topic_id, "Topic", active=False)
    return {"message": "Topic archived"}


@router.post("/topics/{topic_id}/restore")
def restore_topic(topic_id: UUID, database: DB) -> dict[str, str]:
    _set_active(database, Topic, topic_id, "Topic", active=True)
    return {"message": "Topic restored"}


# --------------------------------------------------------------------------- #
# Problems
# --------------------------------------------------------------------------- #
@router.post("/problems", response_model=ProblemResponse, status_code=status.HTTP_201_CREATED)
def create_problem(payload: ProblemCreate, database: DB) -> ProblemResponse:
    data = payload.model_dump()
    _require_topic(database, data.get("topic_id"))
    problem = _create(database, Problem, data)
    return problem_response(_fetch(database, Problem, problem.id, "Problem", PROBLEM_LOADERS))


@router.patch("/problems/{problem_id}", response_model=ProblemResponse)
def update_problem(problem_id: UUID, payload: ProblemUpdate, database: DB) -> ProblemResponse:
    problem = _fetch(database, Problem, problem_id, "Problem", PROBLEM_LOADERS)
    _require_topic(database, payload.model_dump(exclude_unset=True).get("topic_id"))
    _apply_patch(problem, payload)
    _commit(database)
    return problem_response(_fetch(database, Problem, problem_id, "Problem", PROBLEM_LOADERS))


@router.delete("/problems/{problem_id}")
def archive_problem(problem_id: UUID, database: DB) -> dict[str, str]:
    _set_active(database, Problem, problem_id, "Problem", active=False)
    return {"message": "Problem archived"}


@router.post("/problems/{problem_id}/restore")
def restore_problem(problem_id: UUID, database: DB) -> dict[str, str]:
    _set_active(database, Problem, problem_id, "Problem", active=True)
    return {"message": "Problem restored"}


# --------------------------------------------------------------------------- #
# Resources
# --------------------------------------------------------------------------- #
@router.post("/resources", response_model=ResourceResponse, status_code=status.HTTP_201_CREATED)
def create_resource(payload: ResourceCreate, database: DB) -> ResourceResponse:
    data = payload.model_dump()
    _require_topic(database, data.get("topic_id"))
    resource = _create(database, Resource, data)
    return resource_response(_fetch(database, Resource, resource.id, "Resource", RESOURCE_LOADERS))


@router.patch("/resources/{resource_id}", response_model=ResourceResponse)
def update_resource(resource_id: UUID, payload: ResourceUpdate, database: DB) -> ResourceResponse:
    resource = _fetch(database, Resource, resource_id, "Resource", RESOURCE_LOADERS)
    _require_topic(database, payload.model_dump(exclude_unset=True).get("topic_id"))
    _apply_patch(resource, payload)
    _commit(database)
    return resource_response(_fetch(database, Resource, resource_id, "Resource", RESOURCE_LOADERS))


@router.delete("/resources/{resource_id}")
def delete_resource(resource_id: UUID, database: DB) -> dict[str, str]:
    resource = _fetch(database, Resource, resource_id, "Resource")
    database.delete(resource)
    _commit(database)
    return {"message": "Resource deleted"}
