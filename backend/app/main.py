"""StockFlow API entrypoint."""

import json
import logging
import time
import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.api.router import api_router
from app.core.config import settings
from app.core.errors import register_exception_handlers
from app.db.session import SessionLocal

APP_VERSION = "1.0.0"


class JsonFormatter(logging.Formatter):
    """Structured single-line logs for container platforms such as Railway."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname.lower(),
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key in ("request_id", "method", "path", "status", "duration_ms"):
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def _configure_logging() -> None:
    handler = logging.StreamHandler()
    if settings.log_format == "json":
        handler.setFormatter(JsonFormatter())
    else:
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        handlers=[handler],
        force=True,
    )


_configure_logging()
logger = logging.getLogger("stockflow")


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info("StockFlow API starting (environment=%s)", settings.environment)
    if settings.seed_demo_data:
        try:
            from app.seed import ensure_seed_if_configured

            ensure_seed_if_configured()
        except Exception:  # noqa: BLE001 - seeding must never take the API down
            logger.exception("Demo seeding skipped due to an error")
    yield
    logger.info("StockFlow API shutting down")


app = FastAPI(
    title="StockFlow API",
    description=(
        "Inventory & Order Fulfillment Management Platform. Multi-warehouse stock, "
        "transactional reservations, purchasing, fulfillment and analytics."
    ),
    version=APP_VERSION,
    openapi_url="/api/openapi.json",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"https://.*\.up\.railway\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Idempotent-Replay"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attach a request id and emit one structured access-log line per request."""

    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        started = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - started) * 1000, 1)
        response.headers["X-Request-ID"] = request_id
        if not request.url.path.startswith("/api/health"):
            logger.info(
                "%s %s -> %s",
                request.method,
                request.url.path,
                response.status_code,
                extra={
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "duration_ms": duration_ms,
                },
            )
        return response


app.add_middleware(RequestContextMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
register_exception_handlers(app)
app.include_router(api_router, prefix="/api")


def _database_status() -> str:
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        return "up"
    except Exception:  # noqa: BLE001 - health checks must never raise
        logger.exception("Database health check failed")
        return "down"


def _health_payload(database: str) -> dict:
    return {
        "status": "ok" if database == "up" else "degraded",
        "service": "stockflow-api",
        "version": APP_VERSION,
        "database": database,
        "environment": settings.environment,
    }


@app.get("/api/health/live", tags=["System"])
def liveness() -> dict:
    """Liveness probe: the process is running and can serve traffic."""
    return {"status": "ok", "service": "stockflow-api", "version": APP_VERSION}


@app.get("/api/health/ready", tags=["System"])
def readiness() -> JSONResponse:
    """Readiness probe: the API can reach its database."""
    database = _database_status()
    status_code = 200 if database == "up" else 503
    return JSONResponse(status_code=status_code, content=_health_payload(database))


@app.get("/api/health", tags=["System"])
def health() -> JSONResponse:
    """Backwards-compatible alias for the readiness probe."""
    return readiness()


@app.get("/api/system/public", tags=["System"])
def public_config() -> dict:
    """Unauthenticated metadata the login screen needs before sign-in."""
    return {
        "name": "StockFlow",
        "version": APP_VERSION,
        "demo_data_enabled": settings.seed_demo_data,
    }


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {
        "name": "StockFlow API",
        "tagline": "Smart Inventory. Reliable Fulfillment. Complete Visibility.",
        "docs": "/api/docs",
        "health": "/api/health",
    }
