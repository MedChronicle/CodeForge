"""Train, tune, evaluate and persist the regression model."""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import platform
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import sklearn
from sklearn.base import clone
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import (
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, RandomizedSearchCV, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from backend.app.core.config import get_settings
from backend.ml.features import FEATURE_NAMES
from backend.ml.synthetic_data import generate_dataset

logger = logging.getLogger(__name__)

SEED = 42


def _candidates() -> dict[str, tuple[Any, dict[str, list]]]:
    """Return each model with its hyperparameter search space."""
    return {
        "ridge": (Ridge(), {"regressor__alpha": [0.01, 0.1, 1.0, 10.0, 100.0]}),
        "gradient_boosting": (
            GradientBoostingRegressor(random_state=SEED),
            {
                "regressor__n_estimators": [120, 250, 500],
                "regressor__max_depth": [2, 3, 4],
                "regressor__learning_rate": [0.02, 0.05, 0.1],
                "regressor__subsample": [0.7, 0.85, 1.0],
            },
        ),
        "hist_gradient_boosting": (
            HistGradientBoostingRegressor(random_state=SEED),
            {
                "regressor__max_iter": [100, 200, 400],
                "regressor__learning_rate": [0.02, 0.05, 0.1],
                "regressor__max_leaf_nodes": [7, 15, 31],
                "regressor__l2_regularization": [0.0, 0.1, 1.0],
            },
        ),
        "random_forest": (
            RandomForestRegressor(random_state=SEED),
            {
                "regressor__n_estimators": [200, 400],
                "regressor__max_depth": [None, 6, 12],
                "regressor__min_samples_leaf": [1, 3, 8],
            },
        ),
    }


def _pipeline(regressor: Any) -> Pipeline:
    return Pipeline([("scale", StandardScaler()), ("regressor", regressor)])


def _validate(x: np.ndarray, y: np.ndarray) -> None:
    if x.ndim != 2 or x.shape[1] != len(FEATURE_NAMES):
        raise ValueError(f"Expected {len(FEATURE_NAMES)} features, got shape {x.shape}")
    if len(x) != len(y):
        raise ValueError("Features and target have different lengths")
    if not (np.isfinite(x).all() and np.isfinite(y).all()):
        raise ValueError("Dataset contains NaN or infinite values")


def _evaluate(model: Any, x: np.ndarray, y: np.ndarray) -> dict[str, float]:
    predicted = model.predict(x)
    return {
        "mae": round(float(mean_absolute_error(y, predicted)), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y, predicted))), 4),
        "r2": round(float(r2_score(y, predicted)), 4),
    }


def _atomic_write(destination: Path, model: Pipeline, report: dict) -> None:
    """Write to temporary files first so a crash cannot leave a half-written model."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        model_tmp = Path(tmp) / "model"
        report_tmp = Path(tmp) / "report"
        joblib.dump(model, model_tmp)
        report["model_sha256"] = hashlib.sha256(model_tmp.read_bytes()).hexdigest()
        report_tmp.write_text(json.dumps(report, indent=2), encoding="utf-8")
        os.replace(model_tmp, destination)
        os.replace(report_tmp, destination.with_suffix(".json"))


def train(output_path: Path | None = None, n_iter: int = 20, cv_folds: int = 5) -> dict:
    """Select the best model by CV MAE, test it on held-out data and save it."""
    features, target = generate_dataset()
    x = np.asarray(features, dtype=float)
    y = np.asarray(target, dtype=float)
    _validate(x, y)

    x_train, x_test, y_train, y_test = train_test_split(x, y, test_size=0.2, random_state=SEED)
    cv = KFold(n_splits=cv_folds, shuffle=True, random_state=SEED)

    leaderboard: dict[str, dict] = {}
    best_name, best_search = "", None
    for name, (regressor, space) in _candidates().items():
        grid_size = int(np.prod([len(values) for values in space.values()]))
        search = RandomizedSearchCV(
            _pipeline(regressor),
            space,
            n_iter=min(n_iter, grid_size),
            cv=cv,
            scoring="neg_mean_absolute_error",
            random_state=SEED,
            n_jobs=-1,
        )
        search.fit(x_train, y_train)
        std = float(search.cv_results_["std_test_score"][search.best_index_])
        leaderboard[name] = {
            "mae_mean": round(float(-search.best_score_), 4),
            "mae_std": round(std, 4),
            "params": search.best_params_,
        }
        logger.info("%s: CV MAE %.4f +/- %.4f", name, -search.best_score_, std)
        if best_search is None or search.best_score_ > best_search.best_score_:
            best_name, best_search = name, search

    best = best_search.best_estimator_
    baseline = _pipeline(DummyRegressor(strategy="median")).fit(x_train, y_train)
    test_metrics = _evaluate(best, x_test, y_test)
    baseline_metrics = _evaluate(baseline, x_test, y_test)
    if test_metrics["mae"] >= baseline_metrics["mae"]:
        raise RuntimeError("Best model does not beat the median baseline; not saving")

    importance = permutation_importance(
        best, x_test, y_test, scoring="neg_mean_absolute_error", n_repeats=10, random_state=SEED
    )
    ranked = sorted(zip(FEATURE_NAMES, importance.importances_mean), key=lambda item: -item[1])

    report = {
        "mae_mean": leaderboard[best_name]["mae_mean"],
        "mae_std": leaderboard[best_name]["mae_std"],
        "features": list(FEATURE_NAMES),
        "model": best_name,
        "test": test_metrics,
        "baseline_test": baseline_metrics,
        "feature_importance": {name: round(float(score), 4) for name, score in ranked},
        "leaderboard": leaderboard,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "versions": {"python": platform.python_version(), "scikit_learn": sklearn.__version__},
        "rows": len(x),
    }

    # The metrics above come from the train/test split; the shipped model uses all rows.
    final_model = clone(best).fit(x, y)
    destination = Path(output_path or get_settings().model_path)
    _atomic_write(destination, final_model, report)
    logger.info("Saved %s to %s", best_name, destination)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Where to save the model")
    parser.add_argument("--n-iter", type=int, default=20, help="Search trials per model")
    parser.add_argument("--cv-folds", type=int, default=5)
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    print(json.dumps(train(args.output, args.n_iter, args.cv_folds), indent=2))


if __name__ == "__main__":
    main()
