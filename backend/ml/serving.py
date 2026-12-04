from __future__ import annotations

from importlib import import_module
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:  # seen by IDEs and type checkers only
    from backend.ml.recommender import recommend_problems
    from backend.ml.skill_estimator import estimate_mastery

__all__ = ["estimate_mastery", "recommend_problems"]

_EXPORTS = {
    "estimate_mastery": "backend.ml.skill_estimator",
    "recommend_problems": "backend.ml.recommender",
}


def __getattr__(name: str) -> Any:
    if name not in _EXPORTS:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    value = getattr(import_module(_EXPORTS[name]), name)
    globals()[name] = value  # cache for later lookups
    return value


def __dir__() -> list[str]:
    return sorted(set(globals()) | set(__all__))
