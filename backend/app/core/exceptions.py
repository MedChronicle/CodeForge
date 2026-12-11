class DomainError(Exception):
    """Expected business error that can safely be returned to the client.

    Never put internal details (SQL, file paths, stack traces) in the message.
    """

    status_code: int = 400
    code: str = "bad_request"
    default_message: str = "Bad request"

    def __init__(
        self,
        message: str | None = None,
        status_code: int | None = None,
        *,
        code: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message or self.default_message
        if status_code is not None:
            self.status_code = status_code
        if code is not None:
            self.code = code
        self.headers = headers
        super().__init__(self.message)

    def to_dict(self) -> dict[str, str]:
        # "detail" matches FastAPI's own errors and your ErrorResponse schema
        return {"detail": self.message, "code": self.code}


class NotFoundError(DomainError):
    status_code = 404
    code = "not_found"
    default_message = "Resource not found"


class AuthenticationError(DomainError):
    status_code = 401
    code = "authentication_failed"
    default_message = "Authentication failed"

    def __init__(self, message: str | None = None, **kwargs) -> None:
        # 401 responses should tell clients which scheme to use
        kwargs.setdefault("headers", {"WWW-Authenticate": "Bearer"})
        super().__init__(message, **kwargs)


class PermissionDeniedError(DomainError):
    """Logged in, but not allowed (for example, a non-admin on an admin route)."""

    status_code = 403
    code = "permission_denied"
    default_message = "You do not have permission to do this"


class ConflictError(DomainError):
    """The request clashes with existing data (for example, a duplicate email)."""

    status_code = 409
    code = "conflict"
    default_message = "Resource already exists"


class RateLimitError(DomainError):
    status_code = 429
    code = "rate_limited"
    default_message = "Too many requests"

    def __init__(self, message: str | None = None, retry_after: int | None = None) -> None:
        headers = {"Retry-After": str(retry_after)} if retry_after else None
        super().__init__(message, headers=headers)
