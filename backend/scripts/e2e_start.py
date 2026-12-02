"""Prepare the isolated E2E database and start the API for Playwright.

This script is intentionally restricted to databases whose name ends in
``_e2e`` or ``_test`` so it can never migrate or seed a development or
production database by accident. Playwright starts it through ``webServer``.

Environment (set by ``frontend/playwright.config.ts``):
    DATABASE_URL       test database, e.g. .../stockflow_e2e
    ENVIRONMENT        test
    ALLOW_DEMO_SEED    true
    E2E_BACKEND_PORT   defaults to 8002
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

from app.core.config import settings  # noqa: E402


def _test_database_name() -> str:
    url = make_url(settings.database_url)
    name = url.database or ""
    if not (name.endswith("_e2e") or name.endswith("_test")):
        raise SystemExit(
            f"Refusing to prepare {name!r}: E2E databases must end with _e2e or _test."
        )
    return name


def _ensure_database() -> None:
    name = _test_database_name()
    admin_url = make_url(settings.database_url).set(database="postgres")
    engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        with engine.connect() as connection:
            exists = connection.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :name"), {"name": name}
            ).scalar()
            if not exists:
                connection.execute(text(f'CREATE DATABASE "{name}"'))
                print(f"Created E2E database {name}")
            else:
                print(f"Using existing E2E database {name}")
    finally:
        engine.dispose()


def _migrate() -> None:
    from alembic.config import Config

    from alembic import command

    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(config, "head")
    print("E2E migrations at head")


def _seed() -> None:
    from app.seed import seed_demo_data

    seeded = seed_demo_data()
    print("E2E demo data seeded" if seeded else "E2E database already seeded")


def main() -> None:
    _ensure_database()
    _migrate()
    _seed()

    import uvicorn

    port = int(os.environ.get("E2E_BACKEND_PORT", "8002"))
    uvicorn.run("app.main:app", host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    main()
