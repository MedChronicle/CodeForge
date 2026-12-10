from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

Theme = Literal["dark", "light", "system"]

# Language tags such as "en", "hi" or "en-IN"
LANGUAGE_PATTERN = r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$"


class UserSettingsUpdate(BaseModel):
    """Partial update: only the fields the client sends are changed."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    theme: Theme | None = None
    reduce_motion: StrictBool | None = None
    preferred_language: str | None = Field(
        default=None, pattern=LANGUAGE_PATTERN, max_length=20
    )

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Send at least one setting to update.")
        return self


class UserSettings(BaseModel):
    """Shape returned to the client, so responses are validated too."""

    model_config = ConfigDict(from_attributes=True)

    theme: Theme = "system"
    reduce_motion: bool = False
    preferred_language: str | None = None
