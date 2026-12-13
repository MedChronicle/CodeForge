from fastapi import APIRouter, Depends

from backend.app.api.routes import (
    admin,
    auth,
    health,
    ml,
    problems,
    progress,
    progress_analytics,
    resources,
    revision,
    sheet,
    topics,
    users,
)
from backend.app.core.rate_limit import rate_limit

# Shown in the API docs for every route that needs a login
PROTECTED_RESPONSES = {
    401: {"description": "Missing or invalid access token"},
    403: {"description": "Not allowed to do this"},
    429: {"description": "Too many requests"},
}

# Stricter limit for login and token refresh, to slow down password guessing.
# This is counted separately from the app-wide limit.
auth_rate_limit = Depends(rate_limit(10, 60, scope="auth"))

api_router = APIRouter(prefix="/api")

# Public: no login needed
api_router.include_router(health.router)
api_router.include_router(
    auth.router,
    dependencies=[auth_rate_limit],
    responses={429: PROTECTED_RESPONSES[429]},
)

# Everything below needs a logged-in user (admin also needs an admin)
for protected_router in (
    users.router,
    topics.router,
    problems.router,
    resources.router,
    sheet.router,
    progress.router,
    revision.router,
    ml.router,
    progress_analytics.router,
    admin.router,
):
    api_router.include_router(protected_router, responses=PROTECTED_RESPONSES)
