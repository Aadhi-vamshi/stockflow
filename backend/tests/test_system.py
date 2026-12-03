"""System probes, security headers and production configuration guards."""

import pytest
from pydantic import ValidationError

from app.core.config import DEFAULT_JWT_SECRET, Settings
from app.main import APP_VERSION


def test_liveness_probe_does_not_require_auth(client):
    response = client.get("/api/health/live")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "stockflow-api"
    assert body["version"] == APP_VERSION


def test_readiness_probe_reports_database_up(client):
    response = client.get("/api/health/ready")
    assert response.status_code == 200
    body = response.json()
    assert body["database"] == "up"
    assert body["status"] == "ok"


def test_health_alias_matches_readiness(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["database"] == "up"


def test_public_config_is_available_without_auth(client):
    response = client.get("/api/system/public")
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "StockFlow"
    assert body["demo_data_enabled"] is False


def test_request_id_is_echoed_and_generated(client):
    response = client.get("/api/health/live", headers={"X-Request-ID": "trace-123"})
    assert response.headers["X-Request-ID"] == "trace-123"

    generated = client.get("/api/health/live")
    assert len(generated.headers["X-Request-ID"]) == 12


def test_security_headers_are_present(client):
    response = client.get("/api/health/live")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"


def test_production_rejects_default_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None, environment="production", jwt_secret=DEFAULT_JWT_SECRET)


def test_production_rejects_short_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None, environment="production", jwt_secret="too-short")


def test_production_accepts_unique_long_secret():
    settings = Settings(
        _env_file=None,
        environment="production",
        jwt_secret="a" * 48,
        database_url="postgresql+psycopg://secure_user:secure_password@db:5432/stockflow",
        allow_demo_seed=False,
        seed_demo_data=False,
    )
    assert settings.is_production is True


def test_production_rejects_default_database_credentials():
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        Settings(_env_file=None, environment="production", jwt_secret="s" * 48)


def test_production_rejects_demo_seeding():
    with pytest.raises(ValidationError, match="Demo seeding"):
        Settings(
            _env_file=None,
            environment="production",
            jwt_secret="s" * 48,
            database_url=("postgresql+psycopg://secure_user:secure_password@db:5432/stockflow"),
            allow_demo_seed=True,
        )


def test_production_accepts_secure_database_and_disabled_seeding():
    settings = Settings(
        _env_file=None,
        environment="production",
        jwt_secret="s" * 48,
        database_url="postgresql+psycopg://secure_user:secure_password@db:5432/stockflow",
        allow_demo_seed=False,
        seed_demo_data=False,
    )
    assert settings.is_production is True
    assert settings.demo_seed_allowed is False


def test_database_url_is_normalised_for_sqlalchemy():
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="postgres://user:pass@host:5432/db",
    )
    assert settings.database_url == "postgresql+psycopg://user:pass@host:5432/db"


def test_invalid_log_format_is_rejected():
    with pytest.raises(ValidationError, match="LOG_FORMAT"):
        Settings(_env_file=None, environment="test", log_format="xml")
