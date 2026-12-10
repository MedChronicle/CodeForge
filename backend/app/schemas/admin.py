from datetime import UTC, datetime
from typing import Annotated

from pydantic import ConfigDict, Field, computed_field

from backend.app.schemas.common import ORMModel

# Counts can never be negative
Count = Annotated[int, Field(ge=0)]


class AdminStatsResponse(ORMModel):
    """Totals shown on the admin dashboard."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "users": 120,
                "problems": 450,
                "topics": 8,
                "resources": 96,
                "active_sheets": 74,
            }
        }
    )

    users: Count = Field(description="Registered user accounts")
    problems: Count = Field(description="Problems in the library")
    topics: Count = Field(description="Topics in the library")
    resources: Count = Field(description="Learning resources")
    active_sheets: Count = Field(description="Learning sheets currently in use")

    # Lets the dashboard show how fresh the numbers are
    generated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    @computed_field(description="Average number of problems per topic")
    @property
    def problems_per_topic(self) -> float:
        return round(self.problems / self.topics, 1) if self.topics else 0.0
