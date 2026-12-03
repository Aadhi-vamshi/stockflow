"""Application configuration loaded from environment variables."""

from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

DEFAULT_JWT_SECRET = "dev-only-change-me-4f8c1d9b2a6e7c3f5a8d0e1b4c7f9a2d"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "StockFlow API"
    environment: str = "development"
    debug: bool = False
    log_level: str = "info"
    log_format: str = "text"

    database_url: str = "postgresql+psycopg://stockflow:stockflow@localhost:55432/stockflow"

    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 720

    cors_origins: str = "http://localhost:5173,http://localhost:4173,http://localhost:3000"
    trust_railway_proxy_headers: bool = False

    seed_demo_data: bool = False
    allow_demo_seed: bool = False
    demo_admin_email: str = "admin@stockflow.dev"
    demo_admin_password: str = "Admin@12345"

    @field_validator("database_url")
    @classmethod
    def _normalise_database_url(cls, value: str) -> str:
        # Railway/Heroku style URLs use the postgres:// scheme; SQLAlchemy needs the driver.
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+psycopg://", 1)
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

    @field_validator("log_format")
    @classmethod
    def _normalise_log_format(cls, value: str) -> str:
        normalised = value.strip().lower()
        if normalised not in {"text", "json"}:
            raise ValueError("LOG_FORMAT must be 'text' or 'json'")
        return normalised

    @model_validator(mode="after")
    def _enforce_production_safety(self) -> "Settings":
        if self.is_production:
            if self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError(
                    "JWT_SECRET must be a unique value of at least 32 characters in production"
                )
            db_url = make_url(self.database_url)
            if db_url.username == "stockflow" and db_url.password == "stockflow":
                raise ValueError(
                    "DATABASE_URL must not use default StockFlow database credentials in production"
                )
            if self.allow_demo_seed or self.seed_demo_data:
                raise ValueError("Demo seeding must be disabled in production")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment.lower() in {"production", "prod"}

    @property
    def demo_seed_allowed(self) -> bool:
        return self.allow_demo_seed and (not self.is_production or self.seed_demo_data)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
