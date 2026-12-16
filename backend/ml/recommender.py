from __future__ import annotations

import math
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime

DIFFICULTY_VALUE = {"Easy": 0.25, "Medium": 0.55, "Hard": 0.8}
DEFAULT_MASTERY = 0.35


@dataclass(frozen=True)
class RankingConfig:
    """Tunable ranking parameters. The defaults are heuristics, not fitted values."""

    zpd_weight: float = 0.45
    weakness_weight: float = 0.28
    due_weight: float = 0.17
    popularity_weight: float = 0.10
    target_success: float = 0.675  # centre of the zone of proximal development
    steepness: float = 5.0  # how fast success changes with the skill gap
    topic_penalty: float = 0.08  # per problem already picked from the same topic


def _unit(value: object, default: float) -> float:
    """Convert to a float in [0, 1], using the default for missing or bad values."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return min(1.0, max(0.0, number)) if math.isfinite(number) else default


def predict_success(mastery: float, difficulty: float, config: RankingConfig) -> float:
    """Logistic estimate: rises with mastery and falls with difficulty.

    When mastery equals difficulty, the result is the target success rate.
    """
    offset = math.log(config.target_success / (1 - config.target_success))
    return 1 / (1 + math.exp(-(config.steepness * (mastery - difficulty) + offset)))


def recommend_problems(
    problems: list[dict],
    mastery: Mapping[str, float],
    solved_ids: set[str] | None = None,
    due_ids: set[str] | None = None,
    limit: int = 12,
    config: RankingConfig | None = None,
) -> list[dict]:
    """Rank by ZPD fit, topic weakness, revision due-ness and popularity.

    Results are in recommended order. A topic-diversity penalty applies to the
    order, so "score" values are not necessarily descending.
    """
    if limit <= 0:
        return []
    config = config or RankingConfig()
    solved_ids = solved_ids or set()
    due_ids = due_ids or set()
    ranked_at = datetime.now(UTC).isoformat()

    candidates: dict[str, dict] = {}
    for problem in problems:
        problem_id = str(problem["id"])
        due = problem_id in due_ids
        if problem_id in solved_ids and not due:
            continue

        topic = problem.get("topic") or "arrays"
        current = _unit(mastery.get(topic), DEFAULT_MASTERY)
        difficulty = DIFFICULTY_VALUE.get(problem.get("difficulty"), DIFFICULTY_VALUE["Easy"])
        success = predict_success(current, difficulty, config)
        # 1 at the target, falling linearly to 0 at certain success or failure.
        span = config.target_success if success < config.target_success else 1 - config.target_success
        parts = {
            "zpd": config.zpd_weight * (1 - abs(success - config.target_success) / span),
            "weakness": config.weakness_weight * (1 - current),
            "due": config.due_weight * due,
            "popularity": config.popularity_weight * _unit(problem.get("popularity_score"), 0.5),
        }
        label = topic.replace("-", " ").title()
        if due:
            reason = "Due for spaced review"
        elif success >= 0.85:
            reason = f"Quick win in {label}"
        elif success < 0.45:
            reason = f"Stretch challenge in {label}"
        else:
            reason = f"Build momentum in {label}"

        # Keyed by id, so duplicate problems appear only once.
        candidates[problem_id] = {
            **problem,
            "score": round(sum(parts.values()), 4),
            "score_breakdown": {name: round(value, 4) for name, value in parts.items()},
            "predicted_success": round(success, 3),
            "reason": reason,
            "ranked_at": ranked_at,
        }

    picked: list[dict] = []
    topic_counts: Counter[str] = Counter()
    while candidates and len(picked) < limit:
        best_id = min(
            candidates,
            key=lambda key: (
                config.topic_penalty * topic_counts[candidates[key].get("topic") or "arrays"]
                - candidates[key]["score"],
                key,
            ),
        )
        item = candidates.pop(best_id)
        topic_counts[item.get("topic") or "arrays"] += 1
        picked.append(item)
    return picked
