from collections import OrderedDict, deque
from math import ceil
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request, Response

from backend.app.core.config import get_settings

MAX_TRACKED_CLIENTS = 10_000


class SlidingWindowLimiter:
    """In-memory sliding window. Works for development and single-worker deployments."""

    def __init__(self, max_keys: int = MAX_TRACKED_CLIENTS) -> None:
        self._events: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()
        self._max_keys = max_keys

    def hit(self, key: str, limit: int, window: float) -> tuple[bool, int, int]:
        """Returns (allowed, seconds_until_retry, requests_remaining)."""
        now = monotonic()
        with self._lock:
            bucket = self._events.setdefault(key, deque())
            self._events.move_to_end(key)  # most recently used goes last

            while bucket and now - bucket[0] > window:
                bucket.popleft()

            if len(bucket) >= limit:
                retry_after = max(1, ceil(window - (now - bucket[0])))
                return False, retry_after, 0

            bucket.append(now)
            remaining = limit - len(bucket)

            # Keep memory bounded: drop the least recently used clients
            while len(self._events) > self._max_keys:
                self._events.popitem(last=False)

            return True, 0, remaining

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


limiter = SlidingWindowLimiter()


def _client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def rate_limit(
    requests: int | None = None,
    window_seconds: float | None = None,
    scope: str = "global",
):
    """Build a dependency with its own limit. Each scope counts separately."""

    def dependency(request: Request, response: Response) -> None:
        settings = get_settings()
        limit = requests if requests is not None else settings.rate_limit_requests
        window = window_seconds if window_seconds is not None else settings.rate_limit_window_seconds

        allowed, retry_after, remaining = limiter.hit(f"{scope}:{_client_key(request)}", limit, window)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded",
                headers={"Retry-After": str(retry_after), "X-RateLimit-Limit": str(limit)},
            )
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)

    return dependency


# Same name and behaviour as before: one shared limit from your settings
enforce_rate_limit = rate_limit()
