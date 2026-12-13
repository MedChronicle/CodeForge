
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, get_database
from backend.app.models.user import User
from backend.app.models.user_profile import UserProfile
from backend.app.schemas.auth import UserResponse
from backend.app.schemas.onboarding import OnboardingRequest, ProfileResponse
from backend.app.schemas.user import UserSettingsUpdate
from backend.app.services.user_service import complete_onboarding, get_or_create_profile, update_settings

# Short names for the two dependencies every route here uses
CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[Session, Depends(get_database)]


def no_store(response: Response) -> None:
    """Personal data: browsers and proxies must not keep a copy."""
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(no_store)])


def profile_response(profile: UserProfile) -> ProfileResponse:
    # ProfileResponse reads straight from the database object, so new fields
    # only need adding in one place (the schema)
    return ProfileResponse.model_validate(profile)


@router.get("/me", response_model=UserResponse, summary="Get the logged-in user")
def current_user(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)


@router.get("/me/profile", response_model=ProfileResponse, summary="Get the learning profile")
def get_profile(user: CurrentUser, database: DbSession) -> ProfileResponse:
    return profile_response(get_or_create_profile(database, user.id))


@router.post("/me/onboarding", response_model=ProfileResponse, summary="Save the onboarding answers")
def onboarding(payload: OnboardingRequest, user: CurrentUser, database: DbSession) -> ProfileResponse:
    return profile_response(complete_onboarding(database, user, payload))


@router.patch("/me/settings", response_model=ProfileResponse, summary="Update display settings")
def update_user_settings(payload: UserSettingsUpdate, user: CurrentUser, database: DbSession) -> ProfileResponse:
    return profile_response(update_settings(database, user, payload))
