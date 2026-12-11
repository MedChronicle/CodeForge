from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BeforeValidator, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SECRET_KEY = "local-development-secret-change-me"
DEFAULT_ADMIN_PASSWORD = "change-this-password"

Environment = Annotated[
    Literal["development", "test", "staging", "production"],
    BeforeValidator(lambda v: v.strip().lower() if isinstance(v, str) else v),
]


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or `.env`."""

    app_name: str = Field(default="AlgoForge", alias="APP_NAME")
    environment: Environment = Field(default="development", alias="ENVIRONMENT")
    # repr=False keeps secrets out of logs and error messages that print the settings
    secret_key: str = Field(default=DEFAULT_SECRET_KEY, alias="SECRET_KEY", repr=False)
    access_token_expire_minutes: int = Field(default=30, ge=1, le=1440, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    refresh_token_expire_days: int = Field(default=14, ge=1, le=90, alias="REFRESH_TOKEN_EXPIRE_DAYS")
    database_url: str = Field(default="sqlite:///./algoforge.db", alias="DATABASE_URL")
    # Several origins can be given, separated by commas
    frontend_origin: str = Field(default="http://localhost:5173", alias="FRONTEND_ORIGIN")
    rate_limit_requests: int = Field(default=120, ge=1, alias="RATE_LIMIT_REQUESTS")
    rate_limit_window_seconds: int = Field(default=60, ge=1, alias="RATE_LIMIT_WINDOW_SECONDS")
    ml_model_path: str = Field(default="backend/ml/artifacts/skill_estimator.joblib", alias="ML_MODEL_PATH")
    admin_email: str = Field(default="admin@algoforge.local", alias="ADMIN_EMAIL")
    admin_password: str = Field(default=DEFAULT_ADMIN_PASSWORD, alias="ADMIN_PASSWORD", repr=False)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        populate_by_name=True,
        extra="ignore",
    )

    @field_validator("admin_email")
    @classmethod
    def clean_admin_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("frontend_origin")
    @classmethod
    def valid_origins(cls, value: str) -> str:
        origins = [o.strip().rstrip("/") for o in value.split(",") if o.strip()]
        if not origins:
            raise ValueError("FRONTEND_ORIGIN must contain at least one origin")
        for origin in origins:
            if not origin.startswith(("http://", "https://")):
                raise ValueError(f"Origin must start with http:// or https://: {origin}")
        return ",".join(origins)

    @model_validator(mode="after")
    def refuse_unsafe_production_values(self) -> Self:
        if self.environment != "production":
            return self
        problems = []
        if self.secret_key == DEFAULT_SECRET_KEY or len(self.secret_key) < 32:
            problems.append("SECRET_KEY must be set to a random value of at least 32 characters")
        if self.admin_password == DEFAULT_ADMIN_PASSWORD or len(self.admin_password) < 12:
            problems.append("ADMIN_PASSWORD must be changed and at least 12 characters long")
        if problems:
            raise ValueError("Unsafe production settings: " + "; ".join(problems))
        return self

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def cors_origins(self) -> list[str]:
        return self.frontend_origin.split(",")

    @property
    def model_path(self) -> Path:
        """Return the model path relative to the repository root when needed."""
        path = Path(self.ml_model_path)
        if path.is_absolute():
            return path
        return Path(__file__).resolve().parents[3] / path


@lru_cache
def get_settings() -> Settings:
    return Settings()
