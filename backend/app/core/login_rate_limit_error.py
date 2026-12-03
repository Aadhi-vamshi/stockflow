from app.core.errors import AppError


class LoginRateLimitError(AppError):
    """Raised when login attempts exceed the configured limit."""

    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(
            429,
            "Too many login attempts. Please try again later.",
            "rate_limited",
            headers={"Retry-After": str(max(1, retry_after_seconds))},
        )
