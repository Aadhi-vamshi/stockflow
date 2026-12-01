"""StockFlow API entrypoint."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.api.router import api_router
from app.core.config import settings
from app.core.errors import register_exception_handlers
from app.db.session import SessionLocal

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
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
    version="1.0.0",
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


app.add_middleware(SecurityHeadersMiddleware)
register_exception_handlers(app)
app.include_router(api_router, prefix="/api")


@app.get("/api/health", tags=["System"])
def health() -> dict:
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        database = "up"
    except Exception:  # noqa: BLE001
        database = "down"
    return {
        "status": "ok" if database == "up" else "degraded",
        "service": "stockflow-api",
        "version": "1.0.0",
        "database": database,
        "environment": settings.environment,
    }


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {
        "name": "StockFlow API",
        "tagline": "Smart Inventory. Reliable Fulfillment. Complete Visibility.",
        "docs": "/api/docs",
        "health": "/api/health",
    }
