import logging
from collections.abc import Mapping
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.exceptions import NotFoundError
from backend.app.models.user import User
from backend.app.models.user_profile import UserProfile
from backend.app.schemas.onboarding import OnboardingRequest
from backend.app.schemas.sheet import SheetGenerateRequest
from backend.app.schemas.user import UserSettingsUpdate
from backend.app.services.sheet_service import generate_sheet
from backend.ml.skill_estimator import estimate_mastery

logger = logging.getLogger(__name__)

# Positional defaults passed to estimate_mastery for a user with no history.
# Rename these to match the parameter names in skill_estimator.
INITIAL_ESTIMATOR_ARGS = (35.0, 1.0, 0.0)


def _find_profile(database: Session, user_id: Any, *, lock: bool = False) -> UserProfile | None:
    query = select(UserProfile).where(UserProfile.user_id == user_id)
    if lock:
        # Lock the row and reload it, so we never merge into stale data.
        query = query.with_for_update().execution_options(populate_existing=True)
    return database.scalar(query)


def get_or_create_profile(database: Session, user_id: Any) -> UserProfile:
    """Return the user's profile, creating it safely if it does not exist."""
    profile = _find_profile(database, user_id)
    if profile is not None:
        return profile

    if database.scalar(select(User.id).where(User.id == user_id)) is None:
        raise NotFoundError("User not found")

    try:
        # A savepoint keeps a failed insert from discarding the outer transaction.
        with database.begin_nested():
            profile = UserProfile(user_id=user_id)
            database.add(profile)
    except IntegrityError:
        # Another request may have created it first.
        profile = _find_profile(database, user_id)
        if profile is None:
            raise

    database.commit()
    database.refresh(profile)
    return profile


def complete_onboarding(database: Session, user: User, payload: OnboardingRequest) -> UserProfile:
    """Save onboarding answers and mark complete only after the sheet is generated."""
    user_id = user.id
    profile = get_or_create_profile(database, user_id)

    try:
        mastery = estimate_mastery(payload.self_ratings, [], *INITIAL_ESTIMATOR_ARGS).mastery

        profile.experience_level = payload.experience_level
        profile.self_ratings = payload.self_ratings
        profile.preferred_languages = payload.preferred_languages
        profile.goal = payload.goal
        profile.timeline_days = payload.timeline_days
        profile.daily_minutes = payload.daily_minutes
        profile.mastery = mastery
        profile.onboarding_complete = False
        database.commit()

        generate_sheet(
            database,
            user_id,
            SheetGenerateRequest(
                goal=payload.goal,
                timeline_days=payload.timeline_days,
                daily_minutes=payload.daily_minutes,
                mastery=mastery,
            ),
        )

        profile.onboarding_complete = True
        database.commit()
    except Exception:
        database.rollback()
        logger.exception("Onboarding failed for user_id=%s", user_id)
        raise

    database.refresh(profile)
    return profile


def _deep_merge(current: Mapping[str, Any], changes: Mapping[str, Any]) -> dict[str, Any]:
    """Merge nested settings without mutating either input."""
    merged = dict(current)
    for key, value in changes.items():
        if isinstance(value, Mapping) and isinstance(merged.get(key), Mapping):
            merged[key] = _deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged


def update_settings(database: Session, user: User, payload: UserSettingsUpdate) -> UserProfile:
    """Apply a partial settings update without losing concurrent changes."""
    user_id = user.id
    get_or_create_profile(database, user_id)
    changes = payload.model_dump(mode="json", exclude_none=True)

    try:
        profile = _find_profile(database, user_id, lock=True)
        if profile is None:
            raise NotFoundError("Profile not found")
        profile.settings = _deep_merge(profile.settings or {}, changes)
        database.commit()
    except Exception:
        database.rollback()
        raise

    database.refresh(profile)
    return profile
