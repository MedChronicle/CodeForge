"""Evaluate the saved model on freshly generated data, without refitting it."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from backend.app.core.config import get_settings
from backend.ml.synthetic_data import generate_dataset

# The training script uses seed 42. Evaluating on it would test on training data.
TRAINING_SEED = 42


def _load(path: Path) -> tuple[Any, dict]:
    """Load the model, first checking it against the hash in its training report.

    The check catches corrupted or mismatched files. It is not a security
    control, so only load model files you trust.
    """
    report_path = path.with_suffix(".json")
    report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else {}
    expected = report.get("model_sha256")
    if expected and hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f"{path} does not match the hash in {report_path}")
    return joblib.load(path), report


def _bootstrap_ci(errors: np.ndarray, seed: int, n_resamples: int = 2000) -> list[float]:
    rng = np.random.default_rng(seed)
    means = rng.choice(errors, size=(n_resamples, len(errors))).mean(axis=1)
    return [round(float(v), 4) for v in np.percentile(means, [2.5, 97.5])]


def evaluate(
    model_path: Path | None = None,
    seed: int = 7,
    samples: int = 2400,
    max_mae: float | None = None,
) -> dict[str, Any]:
    """Return metrics for the saved model. Raise RuntimeError if a check fails."""
    if seed == TRAINING_SEED:
        raise ValueError("Use a seed other than the training seed")

    path = Path(model_path or get_settings().model_path)
    model, report = _load(path)

    features, target = generate_dataset(samples=samples, seed=seed)
    x = features.to_numpy()
    y = target.to_numpy()
    prediction = model.predict(x)
    errors = np.abs(y - prediction)
    mae = float(mean_absolute_error(y, prediction))
    # An optimistic baseline: it is allowed to see the evaluation median.
    baseline_mae = float(np.abs(y - np.median(y)).mean())

    result: dict[str, Any] = {
        "mae": round(mae, 4),
        "r2": round(float(r2_score(y, prediction)), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y, prediction))), 4),
        "mae_ci95": _bootstrap_ci(errors, seed),
        "bias": round(float(np.mean(prediction - y)), 4),
        "p95_abs_error": round(float(np.quantile(errors, 0.95)), 4),
        "baseline_mae": round(baseline_mae, 4),
        "out_of_range": int(np.sum((prediction < 0) | (prediction > 1))),
    }

    # Error by true mastery, to show where the model is weakest.
    result["mae_by_mastery"] = {
        label: round(float(errors[mask].mean()), 4)
        for label, mask in (
            ("low", y < 1 / 3),
            ("medium", (y >= 1 / 3) & (y < 2 / 3)),
            ("high", y >= 2 / 3),
        )
        if mask.any()
    }

    half_width = report.get("prediction_interval", {}).get("half_width")
    if half_width is not None:
        result["interval_coverage"] = round(float(np.mean(errors <= half_width)), 4)

    if mae >= baseline_mae:
        raise RuntimeError(f"Model MAE {mae:.4f} does not beat baseline {baseline_mae:.4f}")
    if max_mae is not None and mae > max_mae:
        raise RuntimeError(f"Model MAE {mae:.4f} exceeds the limit of {max_mae}")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, help="Path to the saved model")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--samples", type=int, default=2400)
    parser.add_argument("--max-mae", type=float, help="Fail if MAE is above this")
    args = parser.parse_args()
    print(json.dumps(evaluate(args.model, args.seed, args.samples, args.max_mae), indent=2))


if __name__ == "__main__":
    main()
