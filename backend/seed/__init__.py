"""Deterministic catalog and database seeding utilities.

Public names load on first use, so reading a catalog does not import the
database layer or settings.

    from backend.seed import TOPIC_CATALOG, study_plan, run_seed
"""
from __future__ import annotations

from importlib import import_module

# public name -> (submodule, attribute)
_EXPORTS = {
    "TOPIC_CATALOG": ("topic_catalog", "TOPIC_CATALOG"),
    "notes_for_topic": ("topic_catalog", "notes_for_topic"),
    "PROBLEM_CATALOG": ("problem_catalog", "PROBLEM_CATALOG"),
    "ProblemEntry": ("problem_catalog", "ProblemEntry"),
    "all_problems": ("problem_catalog", "all_problems"),
    "find_problems": ("problem_catalog", "find_problems"),
    "study_plan": ("problem_catalog", "study_plan"),
    "RESOURCE_CATALOG": ("resource_catalog", "RESOURCE_CATALOG"),
    "Catalog": ("catalog_engine", "Catalog"),
    "CatalogError": ("catalog_engine", "CatalogError"),
    "live_snapshot": ("live_problems", "snapshot"),
    "live_report": ("live_problems", "report"),
    # Not called "seed": that name belongs to the backend.seed.seed submodule.
    "run_seed": ("seed", "seed"),
    "validate_catalogs": ("seed", "validate_catalogs"),
}

__all__ = sorted(_EXPORTS)


def __getattr__(name: str):
    try:
        module, attribute = _EXPORTS[name]
    except KeyError:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}") from None
    value = getattr(import_module(f".{module}", __name__), attribute)
    globals()[name] = value  # later lookups skip this function
    return value


def __dir__() -> list[str]:
    return sorted(set(globals()) | set(__all__))
