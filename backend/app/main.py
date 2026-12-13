import logging
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from backend import __version__
from backend.app.api.router import api_router
from backend.app.core.config import get_settings
from backend.app.core.database import check_database, dispose_engine, init_db
from backend.app.core.exceptions import DomainError
from backend.app.core.logging import configure_logging, request_id_var
from backend.app.core.rate_limit import enforce_rate_limit

logger = logging.getLogger(__name__)
settings = get_settings()

# Monitors call these often, so they are never rate limited
RATE_LIMIT_EXEMPT_PATHS = {"/api/health", "/api/ready"}
SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    if settings.is_production:
        # Production tables come from migrations: run `alembic upgrade head` first
        logger.info("Production mode: skipping init_db(), expecting migrations to be applied")
    else:
        init_db()
    logger.info("%s %s started (%s)", settings.app_name, __version__, settings.environment)
    yield
    dispose_engine()
    logger.info("%s stopped", settings.app_name)


def global_rate_limit(request: Request, response: Response) -> None:
    # A dependency (not middleware): errors raised here become proper 429 responses
    if request.url.path not in RATE_LIMIT_EXEMPT_PATHS:
        enforce_rate_limit(request, response)


app = FastAPI(
    title=settings.app_name,
    version=__version__,
    lifespan=lifespan,
    dependencies=[Depends(global_rate_limit)],
    # Hide the interactive docs in production
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)

# Middleware order: the one added LAST is outermost, so CORS goes last and
# even error responses carry CORS headers.
app.add_middleware(GZipMiddleware, minimum_size=1000)


@app.middleware("http")
async def request_context(request: Request, call_next):
    incoming = request.headers.get("X-Request-ID", "")
    request_id = incoming if SAFE_REQUEST_ID.match(incoming) else uuid4().hex
    token = request_id_var.set(request_id)
    try:
        response = await call_next(request)
    finally:
        request_id_var.reset(token)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


allowed_origins = list(settings.cors_origins)
if not settings.is_production:
    allowed_origins.append("http://localhost:5173")
development_origin_regex = (
    r"https?://(localhost|127\.0\.0\.1)(:\d+)?$" if settings.environment == "development" else None
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(allowed_origins)),
    allow_origin_regex=development_origin_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    # Lets browser code read these response headers
    expose_headers=["X-Request-ID", "Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
)


@app.exception_handler(DomainError)
async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "code": getattr(exc, "code", "error")},
        headers=getattr(exc, "headers", None),
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception) -> JSONResponse:
    # Details go to the logs only, never to the client
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error", "code": "internal_error"})


@app.get("/")
def root() -> dict[str, str]:
    info = {"name": "AlgoForge API", "version": __version__, "health": "/api/health"}
    if not settings.is_production:
        info["docs"] = "/docs"
    return info


@app.get("/api/ready")
def ready() -> JSONResponse:
    """Readiness: 200 only when the database answers. /api/health only says the app is up."""
    if check_database():
        return JSONResponse({"status": "ready"})
    return JSONResponse({"status": "database unavailable"}, status_code=503)


app.include_router(api_router)
