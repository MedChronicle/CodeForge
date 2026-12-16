# AlgoForge Skill Estimator Model Card

## Overview

| Item | Detail |
|---|---|
| Task | Regression: estimate mastery on a 0–1 scale |
| Inputs | `self_rating`, `solved_ratio`, `avg_time_minutes` (scaled as minutes / 120), `attempts`, `hints_used`, `recent_success`, all 0–1 |
| Selected model | Ridge regression (on the current synthetic data) |
| Status | Prototype. Not validated on real learners |

## Intended use

A directional mastery signal for each topic during onboarding and after progress
events. The recommender uses it to place problems near a zone of proximal
development.

**Out of scope:** hiring or admission decisions, grading, ranking or comparing
learners, or any claim about a learner's actual ability.

## Training data

2,400 synthetic records (seed 42). A hidden ability value drives all six
features, so they are correlated. The target is a weighted sum of the features
plus Gaussian noise, which is larger when there are fewer attempts, clipped to
0–1. No real learner data is bundled.

Optional non-linear effects, self-rating bias and outliers are available for
stress testing. They are off by default and not used for the results below.

## Training procedure

- 80/20 train/test split.
- Candidates: Ridge, Gradient Boosting, Histogram Gradient Boosting, Random
  Forest, Extra Trees, and a stack of the best three.
- Randomised hyperparameter search (20 trials per model), 5-fold
  cross-validation repeated twice, selected by mean absolute error (MAE).
- A model is saved only if it beats a median baseline on the test set.
- The saved model is refit on all rows, so the figures below describe the
  procedure's 80% training fit.

## Performance on synthetic data

| Metric (test set) | Selected model | Median baseline |
|---|---|---|
| MAE | 0.0495 (95% CI 0.0463–0.0529) | 0.1264 |
| RMSE | 0.0625 | 0.1548 |
| R² | 0.837 | 0.000 |

| Candidate | CV MAE (mean ± std) |
|---|---|
| Ridge | 0.0537 ± 0.0016 |
| Stacking | 0.0538 ± 0.0015 |
| Extra Trees | 0.0560 ± 0.0017 |
| Gradient Boosting | 0.0561 ± 0.0017 |
| Histogram Gradient Boosting | 0.0563 ± 0.0016 |
| Random Forest | 0.0568 ± 0.0017 |

Training MAE was 0.0535, so there is no sign of overfitting on this data.

**Prediction interval:** ±0.112 for a 90% target, with 92.9% coverage on the
test set. This is an average over all records, not a guarantee for one learner.

**Feature importance** (rise in test MAE when shuffled): self_rating 0.032,
solved_ratio 0.031, recent_success 0.018, avg_time_minutes 0.008,
attempts 0.005, hints_used 0.002.

These results show only that the model recovers the formula that generated the
data. They say nothing about accuracy for real learners.

## Use in recommendations

The recommender's `predicted_success` is not an output of this model. It is a
hand-set logistic function of mastery minus problem difficulty, about 68% when
they match. Neither its constants nor the ranking weights are fitted to data.

## Limitations and risks

- Synthetic data cannot represent every learner, language, disability or
  educational context.
- Self-rating is among the most influential features, and real self-ratings can
  be miscalibrated.
- Recent history can be sparse, especially for new users.
- Solve time and hint use may reflect accessibility needs or language barriers
  rather than skill.
- Recommendations shape what learners practise, which affects later data.
- The output is not a hiring prediction, exam score or guarantee of success.

## Before production use

- Train and evaluate on consented, anonymised learner outcomes.
- Check error and interval coverage across learner groups.
- Check that predicted success matches observed success rates.
- Monitor feature and performance drift, and define when to retrain.
- Let learners see and correct their estimate.

## Reproducibility

Python 3.13.18, NumPy 2.5.3, SciPy 1.18.1, scikit-learn 1.9.1. Measured on
2026-12-16. The training report records versions and hashes of the data and
model.
