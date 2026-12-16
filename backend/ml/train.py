"""Train, tune, ensemble, evaluate and persist the regression model."""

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
import scipy
import sklearn
from scipy.stats import loguniform, randint, uniform
from sklearn.base import clone
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
    StackingRegressor,
)
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge, RidgeCV
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import (
    RandomizedSearchCV,
    RepeatedKFold,
    cross_val_predict,
    cross_val_score,
    KFold,
    train_test_split,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from backend.app.core.config import get_settings
from backend.ml.features import FEATURE_NAMES
from backend.ml.synthetic_data import generate_dataset

logger = logging.getLogger(__name__)

SEED = 42
SCORING = "neg_mean_absolute_error"


def _candidates() -> dict[str, tuple[Any, dict[str, Any]]]:
    """Return each model with its hyperparameter search distributions."""
    forest_space = {
        "regressor__n_estimators": randint(200, 501),
        "regressor__max_depth": [None, 6, 12, 20],
        "regressor__min_samples_leaf": randint(1, 9),
        "regressor__max_features": [0.5, 0.75, 1.0],
    }
    return {
        "ridge": (Ridge(), {"regressor__alpha": loguniform(1e-3, 1e3)}),
        "gradient_boosting": (
            GradientBoostingRegressor(random_state=SEED),
            {
                "regressor__loss": ["squared_error", "absolute_error", "huber"],
                "regressor__n_estimators": randint(100, 601),
                "regressor__max_depth": randint(2, 5),
                "regressor__learning_rate": loguniform(0.01, 0.2),
                "regressor__subsample": uniform(0.6, 0.4),
            },
        ),
        "hist_gradient_boosting": (
            HistGradientBoostingRegressor(random_state=SEED, early_stopping=False),
            {
                "regressor__loss": ["squared_error", "absolute_error"],
                "regressor__max_iter": randint(100, 501),
                "regressor__learning_rate": loguniform(0.01, 0.2),
                "regressor__max_leaf_nodes": randint(7, 64),
                "regressor__min_samples_leaf": randint(5, 41),
                "regressor__l2_regularization": loguniform(1e-4, 10.0),
            },
        ),
        "random_forest": (RandomForestRegressor(random_state=SEED), forest_space),
        "extra_trees": (ExtraTreesRegressor(random_state=SEED), forest_space),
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


def _bootstrap_mae_ci(errors: np.ndarray, n_resamples: int = 2000) -> list[float]:
    """95% percentile bootstrap interval for the mean absolute error."""
    rng = np.random.default_rng(SEED)
    samples = rng.choice(errors, size=(n_resamples, len(errors)), replace=True)
    low, high = np.percentile(samples.mean(axis=1), [2.5, 97.5])
    return [round(float(low), 4), round(float(high), 4)]


def _conformal_half_width(residuals: np.ndarray, coverage: float) -> float:
    """Half-width of a prediction interval from out-of-fold absolute residuals."""
    n = len(residuals)
    level = min(1.0, np.ceil((n + 1) * coverage) / n)
    return float(np.quantile(residuals, level, method="higher"))


def _summary(scores: np.ndarray, params: dict) -> dict:
    return {
        "mae_mean": round(float(-scores.mean()), 4),
        "mae_std": round(float(scores.std()), 4),
        "params": params,
    }


def _atomic_write(destination: Path, model: Pipeline, report: dict) -> None:
    """Write to temporary files first so a crash cannot leave a half-written file."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        model_tmp = Path(tmp) / "model"
        report_tmp = Path(tmp) / "report"
        joblib.dump(model, model_tmp)
        report["model_sha256"] = hashlib.sha256(model_tmp.read_bytes()).hexdigest()
        report_tmp.write_text(json.dumps(report, indent=2), encoding="utf-8")
        os.replace(model_tmp, destination)
        os.replace(report_tmp, destination.with_suffix(".json"))


def train(
    output_path: Path | None = None,
    n_iter: int = 20,
    cv_folds: int = 5,
    cv_repeats: int = 2,
    coverage: float = 0.9,
    stack: bool = True,
) -> dict:
    """Select the best model by repeated CV MAE, test it on held-out data and save it."""
    if not 0 < coverage < 1:
        raise ValueError("coverage must be between 0 and 1")

    features, target = generate_dataset()
    x = np.asarray(features, dtype=float)
    y = np.asarray(target, dtype=float)
    _validate(x, y)

    x_train, x_test, y_train, y_test = train_test_split(x, y, test_size=0.2, random_state=SEED)
    cv = RepeatedKFold(n_splits=cv_folds, n_repeats=cv_repeats, random_state=SEED)
    inner_cv = KFold(n_splits=cv_folds, shuffle=True, random_state=SEED)

    leaderboard: dict[str, dict] = {}
    fitted: dict[str, Pipeline] = {}
    for name, (regressor, space) in _candidates().items():
        search = RandomizedSearchCV(
            _pipeline(regressor),
            space,
            n_iter=n_iter,
            cv=cv,
            scoring=SCORING,
            random_state=SEED,
            n_jobs=-1,
            error_score="raise",
        )
        search.fit(x_train, y_train)
        splits = cv.get_n_splits()
        scores = np.array(
            [search.cv_results_[f"split{i}_test_score"][search.best_index_] for i in range(splits)]
        )
        params = {
            key: value.item() if isinstance(value, np.generic) else value
            for key, value in search.best_params_.items()
        }
        leaderboard[name] = _summary(scores, params)
        fitted[name] = search.best_estimator_
        logger.info("%s: CV MAE %.4f +/- %.4f", name, -scores.mean(), scores.std())

    if stack:
        top = sorted(leaderboard, key=lambda name: leaderboard[name]["mae_mean"])[:3]
        stacked = _pipeline(
            StackingRegressor(
                estimators=[(name, clone(fitted[name])) for name in top],
                final_estimator=RidgeCV(alphas=np.logspace(-3, 3, 13)),
                cv=inner_cv,
            )
        )
        scores = cross_val_score(stacked, x_train, y_train, cv=cv, scoring=SCORING, n_jobs=-1)
        leaderboard["stacking"] = _summary(scores, {"base_models": top})
        fitted["stacking"] = stacked.fit(x_train, y_train)
        logger.info("stacking: CV MAE %.4f +/- %.4f", -scores.mean(), scores.std())

    best_name = min(leaderboard, key=lambda name: leaderboard[name]["mae_mean"])
    best = fitted[best_name]

    baseline = _pipeline(DummyRegressor(strategy="median")).fit(x_train, y_train)
    test_metrics = _evaluate(best, x_test, y_test)
    baseline_metrics = _evaluate(baseline, x_test, y_test)
    if test_metrics["mae"] >= baseline_metrics["mae"]:
        raise RuntimeError("Best model does not beat the median baseline; not saving")

    # Interval width comes from training data only, so the test set can check it.
    out_of_fold = cross_val_predict(clone(best), x_train, y_train, cv=inner_cv, n_jobs=-1)
    half_width = _conformal_half_width(np.abs(y_train - out_of_fold), coverage)
    test_errors = np.abs(y_test - best.predict(x_test))

    importance = permutation_importance(
        best, x_test, y_test, scoring=SCORING, n_repeats=10, random_state=SEED
    )
    ranked = sorted(zip(FEATURE_NAMES, importance.importances_mean), key=lambda item: -item[1])

    report = {
        "mae_mean": leaderboard[best_name]["mae_mean"],
        "mae_std": leaderboard[best_name]["mae_std"],
        "features": list(FEATURE_NAMES),
        "model": best_name,
        "test": test_metrics,
        "test_mae_ci95": _bootstrap_mae_ci(test_errors),
        "train": _evaluate(best, x_train, y_train),
        "baseline_test": baseline_metrics,
        "prediction_interval": {
            "target_coverage": coverage,
            "half_width": round(half_width, 4),
            "test_coverage": round(float(np.mean(test_errors <= half_width)), 4),
        },
        "feature_importance": {name: round(float(score), 4) for name, score in ranked},
        "leaderboard": leaderboard,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "versions": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "scikit_learn": sklearn.__version__,
        },
        "rows": len(x),
        "data_sha256": hashlib.sha256(x.tobytes() + y.tobytes()).hexdigest(),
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
    parser.add_argument("--cv-repeats", type=int, default=2)
    parser.add_argument("--coverage", type=float, default=0.9, help="Prediction interval coverage")
    parser.add_argument("--no-stack", action="store_true", help="Skip the stacked ensemble")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    report = train(
        args.output,
        args.n_iter,
        args.cv_folds,
        cv_repeats=args.cv_repeats,
        coverage=args.coverage,
        stack=not args.no_stack,
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
