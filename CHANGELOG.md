# Changelog

All notable changes to StockFlow are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Playwright end-to-end suite (17 tests) with an isolated `stockflow_e2e`
  database, API-driven setup and UI-driven lifecycle coverage.
- GitHub Actions CI: backend lint/tests, frontend typecheck/lint/build and E2E.
- Production readiness endpoints (`/api/health/live`, `/api/health/ready`) with
  `503` when the database is unreachable.
- Optional JSON structured logging (`LOG_FORMAT=json`) and per-request
  `X-Request-ID` correlation.
- Frontend Dockerfile and nginx same-origin `/api` proxy; nginx listens on
  `${PORT}` for Railway compatibility.
- `backend/railway.json` and `frontend/railway.json` service configuration.
- Modal focus trap, focus restore and a skip-to-content link.
- Architecture, database, API, operations, deployment, security, release and
  testing documentation.

### Fixed

- Shipment and best-seller bar charts formatted counts as currency.
- Vite proxy target is now read from `.env` and defaults to port `8000`.

### Security

- Production startup rejects the development JWT secret or a secret shorter than
  32 characters.

## [1.0.0] - 2026-12-02

### Added

- Initial release: multi-warehouse inventory, transactional reservations,
  sales orders, fulfillment (pick/pack/ship/deliver), stock transfers, purchase
  orders with partial receiving, dashboards, reports and CSV exports.
- FastAPI + SQLAlchemy 2 + Alembic backend, React 19 + TypeScript frontend,
  PostgreSQL 16, Docker Compose, demo seed data and role-based access control.
