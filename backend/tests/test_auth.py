
from __future__ import annotations

import pytest
from pydantic import ValidationError

from backend.app.core.security import decode_token, hash_password, verify_password
from backend.app.schemas.auth import LoginRequest, RegisterRequest
from backend.app.schemas.onboarding import OnboardingRequest
from backend.app.services.auth_service import authenticate_user, issue_tokens, register_user

PASSWORD = "admin@yoyo"

def make_register(email: str = "learner@example.com", password: str = "secret123") -> RegisterRequest:
    return RegisterRequest(email=email, password=password, display_name="Learner")


def make_onboarding(**overrides) -> OnboardingRequest:
    data = {
        "experience_level": "beginner",
        "self_ratings": {},
        "preferred_languages": ["python"],
        "goal": "placements",
        "timeline_days": 90,
        "daily_minutes": 60,
    }
    data.update(overrides)
    return OnboardingRequest(**data)


# --------------------------------------------------------------------------
# Password hashing
# --------------------------------------------------------------------------
def test_password_hash_round_trip() -> None:
    password_hash = hash_password(PASSWORD)
    assert password_hash != PASSWORD
    assert verify_password(PASSWORD, password_hash)
    assert not verify_password("wrong-password", password_hash)


def test_hashes_are_salted() -> None:
    assert hash_password(PASSWORD) != hash_password(PASSWORD)


def test_hash_does_not_contain_plaintext() -> None:
    assert PASSWORD not in hash_password(PASSWORD)


@pytest.mark.parametrize("password", ["", " ", "pässwörd-✓-🔐", "x" * 72])
def test_hash_round_trip_for_unusual_passwords(password: str) -> None:
    assert verify_password(password, hash_password(password))


def test_verification_is_case_sensitive() -> None:
    assert not verify_password(PASSWORD.upper(), hash_password(PASSWORD))


@pytest.mark.parametrize("bad_hash", ["", "not-a-hash"])
def test_verify_rejects_malformed_hashes(bad_hash: str) -> None:
    # ASSUMPTION: returns False rather than raising.
    try:
        assert verify_password(PASSWORD, bad_hash) is False
    except ValueError:
        pass


# --------------------------------------------------------------------------
# Registration, login and tokens
# --------------------------------------------------------------------------
def test_register_authenticate_and_issue_tokens(database) -> None:
    payload = make_register()
    user = register_user(database, payload)
    authenticated = authenticate_user(
        database, LoginRequest(email=payload.email, password=payload.password)
    )
    access, refresh = issue_tokens(database, authenticated)

    assert user.id == authenticated.id
    assert decode_token(access)["sub"] == str(user.id)
    assert decode_token(refresh, expected_type="refresh")["sub"] == str(user.id)


def test_registered_user_password_is_stored_hashed(database) -> None:
    payload = make_register()
    user = register_user(database, payload)
    stored = user.password_hash  # ASSUMPTION: attribute is named password_hash
    assert stored != payload.password
    assert verify_password(payload.password, stored)


def test_duplicate_registration_is_rejected(database) -> None:
    register_user(database, make_register())
    with pytest.raises(Exception):  # ASSUMPTION: narrow to your domain error (e.g. ConflictError)
        register_user(database, make_register())


def test_email_lookup_is_case_insensitive(database) -> None:
    # ASSUMPTION: emails are normalised to lower case.
    user = register_user(database, make_register(email="Learner@Example.com"))
    authenticated = authenticate_user(
        database, LoginRequest(email="learner@example.com", password="secret123")
    )
    assert authenticated.id == user.id


def test_wrong_password_fails_authentication(database) -> None:
    register_user(database, make_register())
    with pytest.raises(Exception):  # ASSUMPTION: narrow to your auth error
        authenticate_user(database, LoginRequest(email="learner@example.com", password="nope-nope"))


def test_unknown_user_fails_authentication(database) -> None:
    with pytest.raises(Exception):  # ASSUMPTION: same error type as a wrong password
        authenticate_user(database, LoginRequest(email="ghost@example.com", password="secret123"))


def test_wrong_and_unknown_user_errors_are_indistinguishable(database) -> None:
    # Prevents account enumeration.
    register_user(database, make_register())
    errors = []
    for email, password in [("learner@example.com", "wrong-pass"), ("ghost@example.com", "secret123")]:
        with pytest.raises(Exception) as exc:
            authenticate_user(database, LoginRequest(email=email, password=password))
        errors.append((type(exc.value), str(exc.value)))
    assert errors[0] == errors[1]


def test_access_and_refresh_tokens_differ(database) -> None:
    user = register_user(database, make_register())
    access, refresh = issue_tokens(database, user)
    assert access != refresh


def test_refresh_token_cannot_be_used_as_access_token(database) -> None:
    user = register_user(database, make_register())
    _, refresh = issue_tokens(database, user)
    with pytest.raises(Exception):  # ASSUMPTION: decode_token defaults to expected_type="access"
        decode_token(refresh)


def test_access_token_cannot_be_used_as_refresh_token(database) -> None:
    user = register_user(database, make_register())
    access, _ = issue_tokens(database, user)
    with pytest.raises(Exception):
        decode_token(access, expected_type="refresh")


@pytest.mark.parametrize("garbage", ["", "abc", "a.b.c"])
def test_malformed_tokens_are_rejected(garbage: str) -> None:
    with pytest.raises(Exception):
        decode_token(garbage)


def test_tampered_token_is_rejected(database) -> None:
    user = register_user(database, make_register())
    access, _ = issue_tokens(database, user)
    head, payload, signature = access.split(".")
    flipped = "A" if signature[0] != "A" else "B"
    with pytest.raises(Exception):
        decode_token(f"{head}.{payload}.{flipped}{signature[1:]}")


def test_tokens_carry_an_expiry(database) -> None:
    user = register_user(database, make_register())
    access, refresh = issue_tokens(database, user)
    assert "exp" in decode_token(access)
    assert "exp" in decode_token(refresh, expected_type="refresh")


# --------------------------------------------------------------------------
# Request schema validation
# --------------------------------------------------------------------------
@pytest.mark.parametrize("email", ["", "plainaddress", "@no-local.com", "a@", "a b@example.com"])
def test_register_rejects_invalid_emails(email: str) -> None:
    with pytest.raises(ValidationError):
        make_register(email=email)


def test_register_rejects_empty_password() -> None:
    with pytest.raises(ValidationError):
        make_register(password="")


def test_register_rejects_missing_fields() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest(email="learner@example.com")  # type: ignore[call-arg]


# --------------------------------------------------------------------------
# Onboarding schema
# --------------------------------------------------------------------------
def test_onboarding_accepts_a_zero_signal_cold_start() -> None:
    assert make_onboarding().self_ratings == {}


def test_onboarding_accepts_self_ratings() -> None:
    payload = make_onboarding(self_ratings={"arrays": 3, "trees": 1})
    assert payload.self_ratings == {"arrays": 3, "trees": 1}


@pytest.mark.parametrize("level", ["beginner", "intermediate", "advanced"])
def test_onboarding_accepts_each_experience_level(level: str) -> None:
    # ASSUMPTION: these three levels exist.
    assert make_onboarding(experience_level=level).experience_level == level


def test_onboarding_rejects_unknown_experience_level() -> None:
    with pytest.raises(ValidationError):
        make_onboarding(experience_level="wizard")


@pytest.mark.parametrize("field,value", [
    ("timeline_days", 0),
    ("timeline_days", -5),
    ("daily_minutes", 0),
    ("daily_minutes", -30),
])
def test_onboarding_rejects_non_positive_budgets(field: str, value: int) -> None:
    with pytest.raises(ValidationError):
        make_onboarding(**{field: value})


def test_onboarding_rejects_empty_language_list() -> None:
    # ASSUMPTION: at least one preferred language is required.
    with pytest.raises(ValidationError):
        make_onboarding(preferred_languages=[])


def test_onboarding_rejects_wrong_types() -> None:
    with pytest.raises(ValidationError):
        make_onboarding(daily_minutes="lots")


def test_onboarding_defaults_do_not_leak_between_instances() -> None:
    first = make_onboarding()
    first.self_ratings["arrays"] = 5
    assert make_onboarding().self_ratings == {}
