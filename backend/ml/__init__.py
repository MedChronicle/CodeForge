"""Explainable machine-learning components for adaptive study plans."""

from __future__ import annotations

from importlib import import_module
from typing import TYPE_CHECKING, Any

__version__ = "0.1.0"

# Single source of truth for model inputs. Training, inference and
# explanation code should all import this instead of redefining it.
FEATURE_COLUMNS: tuple[str, ...] = (
    "self_rating",
    "solved_ratio",
    "avg_time_minutes",
    "attempts",
    "hints_used",
    "recent_success",
)

# Public API -> (submodule, attribute). Resolved lazily on first access so
# heavy dependencies (lightgbm, shap, optuna) are not imported at startup.
_LAZY_EXPORTS: dict[str, tuple[str, str]] = {
    "FeatureEngineer": (".features", "FeatureEngineer"),
    "build_pipeline": (".model", "build_pipeline"),
    "train": (".training", "train"),
    "evaluate": (".training", "evaluate"),
    "load_model": (".model", "load_model"),
    "predict": (".model", "predict"),
    "explain_prediction": (".explain", "explain_prediction"),
    "global_importance": (".explain", "global_importance"),
}

__all__ = ["__version__", "FEATURE_COLUMNS", *_LAZY_EXPORTS]

if TYPE_CHECKING:  # gives IDEs and type checkers full visibility
    from .explain import explain_prediction, global_importance
    from .features import FeatureEngineer
    from .model import build_pipeline, load_model, predict
    from .training import evaluate, train


def __getattr__(name: str) -> Any:
    try:
        module_name, attr = _LAZY_EXPORTS[name]
    except KeyError:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}") from None
    value = getattr(import_module(module_name, __name__), attr)
    globals()[name] = value  # cache so __getattr__ runs only once per name
    return value


def __dir__() -> list[str]:
    return sorted(set(globals()) | set(__all__))
