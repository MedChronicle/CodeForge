from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from backend.app.core.config import get_settings
from backend.ml.features import FEATURE_NAMES, make_feature_vector

logger = logging.getLogger(__name__)

DEFAULT_RATING = 2.5
DEFAULT_TOPIC = "arrays"
HEURISTIC_SOURCE = "cold-start heuristic"
DEFAULT_IMPORTANCE = {
    "self_rating": 0.22,
    "solved_ratio": 0.28,
    "avg_time_minutes": 0.12,
    "attempts": 0.10,
    "hints_used": 0.06,
    "recent_success": 0.22,
}


@dataclass
class MasteryEstimate:
    mastery: dict[str, float]
    confidence: dict[str, float]
    feature_importance: dict[str, float]
    model_source: str


class SkillEstimator:
    """Predict per-topic mastery, falling back to a heuristic without a model.

    Limitations: the bundled model is trained on synthetic data, so scores are
    directional. Confidence is a rule of thumb, not a calibrated probability.
    """

    def __init__(self, model_path: Path | None = None) -> None:
        self.model_path = Path(model_path or get_settings().model_path)
        self.model: Any = None
        self.source = HEURISTIC_SOURCE
        self._report: dict = {}
        self._load()

    def _load(self) -> None:
        """Load the model. joblib can execute code, so only use trusted files.

        The hash check detects corrupted or mismatched files, not tampering.
        """
        if not self.model_path.exists():
            logger.warning("No model at %s; using heuristic", self.model_path)
            return
        try:
            report_path = self.model_path.with_suffix(".json")
            report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else {}
            expected = report.get("model_sha256")
            if expected and hashlib.sha256(self.model_path.read_bytes()).hexdigest() != expected:
                raise ValueError("model file does not match its report")
            if report.get("features", list(FEATURE_NAMES)) != list(FEATURE_NAMES):
                raise ValueError("model was trained with different features")
            model = joblib.load(self.model_path)
        except Exception:  # unpickling can raise many types; the service must still start
            logger.exception("Could not load model; using heuristic")
            return
        self.model, self._report = model, report
        regressor = getattr(model, "named_steps", {}).get("regressor", model)
        self.source = f"synthetic {type(regressor).__name__}"

    def _predict(self, vectors: np.ndarray) -> np.ndarray:
        """Score a (topics, features) matrix in one call."""
        if self.model is not None:
            result = np.asarray(self.model.predict(vectors), dtype=float)
        else:
            rating = vectors[:, FEATURE_NAMES.index("self_rating")]
            solved = vectors[:, FEATURE_NAMES.index("solved_ratio")]
            recent = vectors[:, FEATURE_NAMES.index("recent_success")]
            result = 0.45 * rating + 0.30 * solved + 0.25 * recent
        return np.clip(result, 0, 1)

    def predict_topic(self, rating: float, history: list[dict], time: float, attempts: float, hints: float) -> float:
        return float(self._predict(make_feature_vector(rating, history, time, attempts, hints))[0])

    def _importance(self) -> dict[str, float]:
        """Global importance: from the training report, else the model, else defaults."""
        regressor = getattr(self.model, "named_steps", {}).get("regressor", self.model)
        raw = self._report.get("feature_importance")
        if not raw and hasattr(regressor, "feature_importances_"):
            raw = dict(zip(FEATURE_NAMES, regressor.feature_importances_, strict=True))
        raw = raw or DEFAULT_IMPORTANCE
        values = np.clip([float(raw.get(name, 0.0)) for name in FEATURE_NAMES], 0, None)
        total = values.sum() or 1.0
        return {name: round(float(v / total), 3) for name, v in zip(FEATURE_NAMES, values)}

    def _confidence(self, evidence: int) -> float:
        """Grow with the number of history rows relevant to one topic."""
        if self.model is None:
            return round(min(0.70, 0.40 + 0.30 * evidence / (evidence + 10)), 3)
        return round(min(0.92, 0.55 + 0.37 * evidence / (evidence + 10)), 3)

    def estimate(
        self,
        self_ratings: dict[str, float],
        solve_history: list[dict],
        time_per_problem: float,
        attempts: float,
        hints_used: float,
    ) -> MasteryEstimate:
        topics = sorted(set(self_ratings) | {str(r["topic"]) for r in solve_history if r.get("topic")}) or [DEFAULT_TOPIC]

        vectors, evidence = [], []
        for topic in topics:
            # Rows without a topic count towards every topic.
            history = [r for r in solve_history if r.get("topic") is None or str(r["topic"]) == topic]
            evidence.append(len(history))
            vectors.append(
                make_feature_vector(
                    self_ratings.get(topic, DEFAULT_RATING), history, time_per_problem, attempts, hints_used
                )
            )

        scores = self._predict(np.vstack(vectors))
        return MasteryEstimate(
            mastery={t: round(float(s), 3) for t, s in zip(topics, scores)},
            confidence={t: self._confidence(n) for t, n in zip(topics, evidence)},
            feature_importance=self._importance(),
            model_source=self.source,
        )


@lru_cache(maxsize=1)
def _default_estimator() -> SkillEstimator:
    return SkillEstimator()


def estimate_mastery(
    self_ratings: dict[str, float], solve_history: list[dict], time_per_problem: float, attempts: float, hints_used: float
) -> MasteryEstimate:
    """Use a cached estimator. After retraining, call _default_estimator.cache_clear()."""
    return _default_estimator().estimate(self_ratings, solve_history, time_per_problem, attempts, hints_used)
