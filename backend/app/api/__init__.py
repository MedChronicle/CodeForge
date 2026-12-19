"""API package for CodeForge: versioned routers mounted under one root router."""

from __future__ import annotations

import logging
from importlib import import_module

from fastapi import APIRouter

logger = logging.getLogger(__name__)

API_VERSION = "v1"
API_PREFIX = f"/api/{API_VERSION}"

_ROUTE_MODULES: tuple[tuple[str, str, str], ...] = (
    ("app.api.health", "/health", "health"),
    ("app.api.predictions", "/predictions", "predictions"),
    ("app.api.study_plans", "/study-plans", "study-plans"),
)


def _build_router() -> APIRouter:
    root = APIRouter(prefix=API_PREFIX)
    for module_path, prefix, tag in _ROUTE_MODULES:
        try:
            module = import_module(module_path)
        except ModuleNotFoundError as exc:
            # Only skip when the router module itself is missing,
            # not when one of its own dependencies is broken.
            if exc.name != module_path:
                raise
            logger.warning("API module %s not found, skipping", module_path)
            continue
        root.include_router(module.router, prefix=prefix, tags=[tag])
    return root


api_router = _build_router()

__all__ = ["API_PREFIX", "API_VERSION", "api_router"]
