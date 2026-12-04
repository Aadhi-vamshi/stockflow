"""Centralised API error handling."""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("stockflow.errors")


class AppError(Exception):
    """Raised by services to produce a consistent, typed API error."""

    def __init__(
        self,
        status_code: int,
        message: str,
        code: str = "error",
        details: Any = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.code = code
        self.details = details
        self.headers = headers


class NotFoundError(AppError):
    def __init__(self, message: str = "Resource not found", code: str = "not_found") -> None:
        super().__init__(404, message, code)


class ConflictError(AppError):
    def __init__(self, message: str, code: str = "conflict", details: Any = None) -> None:
        super().__init__(409, message, code, details)


class ValidationFailure(AppError):
    def __init__(self, message: str, code: str = "validation_error", details: Any = None) -> None:
        super().__init__(422, message, code, details)


class PermissionDenied(AppError):
    def __init__(self, message: str = "You do not have permission to perform this action") -> None:
        super().__init__(403, message, "forbidden")


class AuthError(AppError):
    def __init__(self, message: str = "Invalid or expired credentials") -> None:
        super().__init__(401, message, "unauthorized", headers={"WWW-Authenticate": "Bearer"})


class InsufficientStockError(ConflictError):
    def __init__(self, sku: str, requested: int, available: int, warehouse: str) -> None:
        super().__init__(
            f"Insufficient stock for {sku} at {warehouse}: requested {requested}, "
            f"available {max(available, 0)}",
            code="insufficient_stock",
            details={
                "sku": sku,
                "requested": requested,
                "available": max(available, 0),
                "warehouse": warehouse,
            },
        )


def _body(message: str, code: str, details: Any = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"detail": message, "code": code}
    if details is not None:
        payload["details"] = details
    return payload


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_body(exc.message, exc.code, exc.details),
            headers=exc.headers,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        message = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return JSONResponse(
            status_code=exc.status_code,
            content=_body(message, "http_error"),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {
                "field": ".".join(str(part) for part in error.get("loc", []) if part != "body"),
                "message": error.get("msg", "Invalid value"),
            }
            for error in exc.errors()
        ]
        first = errors[0]["message"] if errors else "Invalid request"
        return JSONResponse(
            status_code=422,
            content=_body(f"Validation failed: {first}", "validation_error", errors),
        )

    @app.exception_handler(IntegrityError)
    async def integrity_error_handler(request: Request, exc: IntegrityError) -> JSONResponse:
        # Unique constraints still protect against concurrent creates that both
        # pass an application-level duplicate check. Surface a conflict instead
        # of a 500; the request transaction is rolled back by the session
        # dependency before this handler runs.
        logger.warning("Integrity error on %s %s: %s", request.method, request.url.path, exc.orig)
        return JSONResponse(
            status_code=409,
            content=_body(
                "The request conflicts with existing data. Refresh and try again.",
                "conflict",
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content=_body("An unexpected error occurred. Please try again.", "internal_error"),
        )
