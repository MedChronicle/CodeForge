"""Business services used by API routes.

Modules:
    analytics_service: dashboard statistics, streaks and badges.
    auth_service: registration, login and refresh tokens.
    onboarding_service: user profiles, onboarding and settings.
    progress_service: problem progress, XP and streaks.
    revision_service: spaced-repetition scheduling.
    sheet_service: learning sheet generation and retrieval.

Conventions:
    Route handlers pass in the database session.
    Some helpers leave the commit to their caller; check before reusing them.
"""
