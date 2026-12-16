"""Synthetic training data generator.

A hidden "ability" per sample drives all features, so they are correlated:
stronger learners rate themselves higher, solve more, and need less time,
fewer attempts and fewer hints. The target is a weighted sum of the observed
features plus noise that is larger where there is less evidence (few attempts).

Optional controls add non-linear effects, rating bias and outliers for stress
testing. They are all off by default.

It is intentionally not presented as real user data and must be replaced or
recalibrated before production decisions.
"""

from __future__ import annotations

from types import MappingProxyType
from typing import Mapping

import numpy as np
import pandas as pd

# Positive weights raise mastery. Negative weights apply to (1 - feature).
WEIGHTS: Mapping[str, float] = MappingProxyType(
    {
        "self_rating": 0.22,
        "solved_ratio": 0.28,
        "avg_time_minutes": -0.12,  # scaled to 0-1 as minutes / 120
        "attempts": -0.10,
        "hints_used": -0.06,
        "recent_success": 0.22,
    }
)


def generate_dataset(
    samples: int = 2400,
    seed: int = 42,
    *,
    correlation: float = 0.6,
    noise_std: float = 0.06,
    interaction_strength: float = 0.0,
    rating_bias: float = 0.0,
    outlier_fraction: float = 0.0,
) -> tuple[pd.DataFrame, pd.Series]:
    """Return (features, mastery), all values in [0, 1].

    correlation: 0 gives nearly independent features; values near 1 tie them
    closely to the hidden ability.
    noise_std: typical standard deviation of the target noise.
    interaction_strength: size of non-linear effects. Solving many problems
    with many hints counts for less, and recent success counts for more when
    the solved ratio is high.
    rating_bias: how much weaker learners overrate themselves (Dunning-Kruger
    style). It changes the self_rating feature, not the true mastery.
    outlier_fraction: share of targets replaced with random values.
    """
    if samples <= 0:
        raise ValueError("samples must be positive")
    if not 0 <= correlation < 1:
        raise ValueError("correlation must be in [0, 1)")
    if not noise_std >= 0:
        raise ValueError("noise_std cannot be negative")
    if not interaction_strength >= 0:
        raise ValueError("interaction_strength cannot be negative")
    if not 0 <= rating_bias <= 1:
        raise ValueError("rating_bias must be in [0, 1]")
    if not 0 <= outlier_fraction <= 1:
        raise ValueError("outlier_fraction must be in [0, 1]")

    rng = np.random.default_rng(seed)
    ability = rng.standard_normal(samples)

    def latent(direction: int) -> np.ndarray:
        own = rng.standard_normal(samples)
        return direction * correlation * ability + np.sqrt(1 - correlation**2) * own

    def squash(values: np.ndarray, centre: float, spread: float) -> np.ndarray:
        return 1 / (1 + np.exp(-(centre + spread * values)))

    frame = pd.DataFrame(
        {
            "self_rating": squash(latent(1), 0.0, 1.3),
            "solved_ratio": squash(latent(1), 0.4, 1.0),
            "avg_time_minutes": 10 / 120 + (110 / 120) * squash(latent(-1), 0.0, 1.3),
            "attempts": squash(latent(-1), -0.8, 0.9),
            "hints_used": squash(latent(-1), -1.2, 1.1),
            "recent_success": squash(latent(1), 0.7, 1.0),
        }
    )

    signal = sum(
        weight * frame[name] if weight > 0 else -weight * (1 - frame[name])
        for name, weight in WEIGHTS.items()
    ).to_numpy()
    signal = signal + interaction_strength * (
        (frame["solved_ratio"] * (frame["recent_success"] - 0.5))
        - (frame["solved_ratio"] * frame["hints_used"])
    ).to_numpy()

    # Fewer attempts means less evidence, hence more noise.
    scale = noise_std * (1.3 - 0.6 * frame["attempts"].to_numpy())
    target = np.clip(signal + rng.normal(0, scale), 0, 1)

    # Applied after the signal, so the bias misleads the model, not the truth.
    overrating = rating_bias * squash(-ability, 0.0, 2.0)
    frame["self_rating"] += overrating * (1 - frame["self_rating"])

    outliers = rng.random(samples) < outlier_fraction
    target[outliers] = rng.random(outliers.sum())

    return frame, pd.Series(target, name="mastery")
