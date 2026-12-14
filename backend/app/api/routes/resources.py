"""Resource routes: filtered, searchable and paginated listing."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from backend.app.api.deps import get_database
from backend.app.api.routes.errors import service_errors
from backend.app.api.routes.serializers import resource_response
from backend.app.models.resource import Resource
from backend.app.schemas.resource import ResourceResponse

Database = Annotated[Session, Depends(get_database)]

router = APIRouter(prefix="/resources", tags=["resources"])


@router.get("", response_model=list[ResourceResponse])
def list_resources(
    response: Response,
    database: Database,
    topic: Annotated[str | None, Query(max_length=100, description="Topic slug")] = None,
    kind: Annotated[str | None, Query(max_length=50)] = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int | None, Query(ge=1, le=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[ResourceResponse]:
    filters = []
    if topic:
        filters.append(Resource.topic.has(slug=topic))
    if kind:
        filters.append(Resource.kind == kind)
    if search and (term := search.strip()):
        # autoescape makes % and _ match literally
        filters.append(
            or_(
                *(
                    column.icontains(term, autoescape=True)
                    for column in (Resource.title, Resource.channel, Resource.description)
                )
            )
        )

    query = (
        select(Resource)
        .options(joinedload(Resource.topic))
        .where(*filters)
        .order_by(Resource.created_at, Resource.id)  # id breaks timestamp ties
        .offset(offset)
        .limit(limit)
    )
    count_query = select(func.count()).select_from(Resource).where(*filters)

    with service_errors(database, "list_resources", "anonymous"):
        total = database.scalar(count_query) or 0
        resources = database.scalars(query).all()
        response.headers["X-Total-Count"] = str(total)
        return [resource_response(resource) for resource in resources]
