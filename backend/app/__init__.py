"""FastAPI application package for AlgoForge."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from typing import TYPE_CHECKING, AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

if TYPE_CHECKING:
    from collections.abc import Sequence

__version__ = "0.1.0"
APP_NAME = "AlgoForge"

logger = logging.getLogger(__name__)


def _env_list(name: str, default: Sequence[str]) -> list[str]:
    raw = os.getenv(name)
    if not raw:
        return list(default)
    return [item.strip() for item in raw.split(",") if item.strip()]


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    logger.info("Starting %s v%s", APP_NAME, __version__)
    # Warm the ML model once at startup so the first request is fast.
    # A missing model must not stop the app from booting.
    try:
        from backend.ml import load_model

        app.state.model = load_model(os.getenv("MODEL_PATH", "model.joblib"))
        logger.info("ML model loaded")
    except Exception as exc:  # noqa: BLE001
        app.state.model = None
        logger.warning("ML model not loaded (%s); predictions will return 503", exc)
    yield
    logger.info("Shutting down %s", APP_NAME)


def create_app() -> FastAPI:
    """Application factory. Use `uvicorn app:create_app --factory`."""
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))

    app = FastAPI(
        title=APP_NAME,
        version=__version__,
        description="Adaptive study plans with explainable ML.",
        lifespan=_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_env_list("CORS_ORIGINS", ["http://localhost:3000"]),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    from app.api import api_router  # imported here to avoid circular imports

    app.include_router(api_router)

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, str]:
        return {"name": APP_NAME, "version": __version__, "docs": "/docs"}

    return app


__all__ = ["APP_NAME", "__version__", "create_app"]
