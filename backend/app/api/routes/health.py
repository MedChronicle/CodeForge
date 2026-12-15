import asyncio
import inspect
import os
import platform
import time
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Awaitable, Callable, Dict, List, Optional, Union

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, Field

SERVICE_NAME = "algoforge-api"
SERVICE_VERSION = os.getenv("APP_VERSION", "0.1.0")
CHECK_TIMEOUT_SECONDS = float(os.getenv("HEALTH_CHECK_TIMEOUT", "2.0"))

_STARTED_AT = time.monotonic()
_STARTED_AT_UTC = datetime.now(timezone.utc)

router = APIRouter(tags=["health"])


class Status(str, Enum):
    OK = "ok"
    DEGRADED = "degraded"
    DOWN = "down"


class LivenessResponse(BaseModel):
    status: Status = Field(..., description="Always 'ok' if the process is running.")
    service: str
    version: str
    uptime_seconds: float
    started_at: datetime
    timestamp: datetime


class CheckResult(BaseModel):
    status: Status
    latency_ms: float
    detail: Optional[str] = None


class ReadinessResponse(BaseModel):
    status: Status
    service: str
    version: str
    checks: Dict[str, CheckResult]
    timestamp: datetime


class InfoResponse(BaseModel):
    service: str
    version: str
    python_version: str
    platform: str
    environment: str
    started_at: datetime
    uptime_seconds: float


# A check returns True/None for healthy, False for unhealthy, or raises.
# It may be sync or async.
HealthCheck = Callable[[], Union[Any, Awaitable[Any]]]
_checks: Dict[str, HealthCheck] = {}


def register_check(name: str, check: HealthCheck) -> None:
    """Register a dependency check (database, cache, queue...) for /health/ready."""
    _checks[name] = check


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _uptime() -> float:
    return round(time.monotonic() - _STARTED_AT, 3)


async def _run_check(check: HealthCheck) -> CheckResult:
    start = time.perf_counter()
    try:
        if inspect.iscoroutinefunction(check):
            outcome = await asyncio.wait_for(check(), timeout=CHECK_TIMEOUT_SECONDS)
        else:
            outcome = await asyncio.wait_for(
                asyncio.to_thread(check), timeout=CHECK_TIMEOUT_SECONDS
            )
            if inspect.isawaitable(outcome):
                outcome = await asyncio.wait_for(outcome, timeout=CHECK_TIMEOUT_SECONDS)
        state = Status.DOWN if outcome is False else Status.OK
        detail = "check returned False" if outcome is False else None
    except asyncio.TimeoutError:
        state, detail = Status.DOWN, f"timed out after {CHECK_TIMEOUT_SECONDS}s"
    except Exception as exc:  # noqa: BLE001 - a failing check must never crash the endpoint
        state, detail = Status.DOWN, f"{type(exc).__name__}: {exc}"
    latency = round((time.perf_counter() - start) * 1000, 2)
    return CheckResult(status=state, latency_ms=latency, detail=detail)


def _no_cache(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


@router.get("/health", response_model=LivenessResponse, summary="Liveness probe")
def health(response: Response) -> LivenessResponse:
    """Cheap check that the process is up. Does not touch dependencies."""
    _no_cache(response)
    return LivenessResponse(
        status=Status.OK,
        service=SERVICE_NAME,
        version=SERVICE_VERSION,
        uptime_seconds=_uptime(),
        started_at=_STARTED_AT_UTC,
        timestamp=_now(),
    )


@router.get(
    "/health/ready",
    response_model=ReadinessResponse,
    summary="Readiness probe",
    responses={503: {"model": ReadinessResponse, "description": "Not ready"}},
)
async def readiness(response: Response) -> ReadinessResponse:
    """Runs all registered dependency checks concurrently. Returns 503 if any fail."""
    _no_cache(response)
    names: List[str] = list(_checks.keys())
    results = await asyncio.gather(*(_run_check(_checks[n]) for n in names))
    checks = dict(zip(names, results))

    overall = Status.OK
    if any(r.status is Status.DOWN for r in results):
        overall = Status.DOWN
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return ReadinessResponse(
        status=overall,
        service=SERVICE_NAME,
        version=SERVICE_VERSION,
        checks=checks,
        timestamp=_now(),
    )


@router.get("/health/info", response_model=InfoResponse, summary="Service info")
def info(response: Response) -> InfoResponse:
    _no_cache(response)
    return InfoResponse(
        service=SERVICE_NAME,
        version=SERVICE_VERSION,
        python_version=platform.python_version(),
        platform=platform.platform(),
        environment=os.getenv("APP_ENV", "development"),
        started_at=_STARTED_AT_UTC,
        uptime_seconds=_uptime(),
    )
