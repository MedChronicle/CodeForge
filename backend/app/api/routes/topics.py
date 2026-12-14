from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.api.deps import get_database
from backend.app.models.problem import Problem
from backend.app.models.resource import Resource
from backend.app.models.topic import Topic
from backend.app.schemas.topic import TopicResponse

router = APIRouter(prefix="/topics", tags=["topics"])

DbSession = Annotated[Session, Depends(get_database)]
TopicSlug = Annotated[str, Path(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]

# Topics change rarely, so browsers may reuse a response for a minute
CACHE_CONTROL = "public, max-age=60"

# The counts are worked out by the database. Loading every problem and resource
# row just to count them is slow, and gets slower as the library grows.
_problem_count = (
    select(func.count(Problem.id)).where(Problem.topic_id == Topic.id).correlate(Topic).scalar_subquery()
)
_resource_count = (
    select(func.count(Resource.id)).where(Resource.topic_id == Topic.id).correlate(Topic).scalar_subquery()
)


def _active_topics_with_counts():
    return select(Topic, _problem_count.label("problem_count"), _resource_count.label("resource_count")).where(
        Topic.is_active.is_(True)
    )


def _to_response(topic: Topic, problem_count: int, resource_count: int) -> TopicResponse:
    response = TopicResponse.model_validate(topic)
    return response.model_copy(update={"problem_count": problem_count, "resource_count": resource_count})


@router.get("", response_model=list[TopicResponse], summary="List active topics in display order")
def list_topics(response: Response, database: DbSession) -> list[TopicResponse]:
    rows = database.execute(_active_topics_with_counts().order_by(Topic.order_index, Topic.name)).all()
    response.headers["Cache-Control"] = CACHE_CONTROL
    return [_to_response(topic, problems, resources) for topic, problems, resources in rows]


@router.get(
    "/{slug}",
    response_model=TopicResponse,
    summary="Get one topic by its slug",
    responses={404: {"description": "Topic not found"}},
)
def get_topic(slug: TopicSlug, response: Response, database: DbSession) -> TopicResponse:
    row = database.execute(_active_topics_with_counts().where(Topic.slug == slug)).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Topic not found")
    response.headers["Cache-Control"] = CACHE_CONTROL
    topic, problems, resources = row
    return _to_response(topic, problems, resources)
