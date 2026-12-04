# Changelog

All notable changes to StockFlow are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-04

### Added

- Persistent login rate limiting: 5 failed attempts per email + client IP and 30
  per IP in a 15-minute window, returning `429` with `Retry-After`. Bucket keys
  are HMAC-SHA256 hashed and the `login_rate_limits` table expires old rows.
- Playwright end-to-end suite (17 tests) with an isolated `stockflow_e2e`
  database, API-driven setup and UI-driven lifecycle coverage.
- GitHub Actions CI: backend lint/tests/migrations, frontend
  typecheck/lint/build and E2E. The backend job applies the Alembic chain to a
  fresh database and runs `alembic check` to catch model/migration drift.
- Production readiness endpoints (`/api/health/live`, `/api/health/ready`) with
  `503` when the database is unreachable, plus an unauthenticated
  `/api/system/public` config endpoint.
- Optional JSON structured logging (`LOG_FORMAT=json`) and per-request
  `X-Request-ID` correlation.
- Frontend Dockerfile and nginx same-origin `/api` proxy with a CSP, frame
  protection and permissions policy.
- Modal focus trap, focus restore and a skip-to-content link; form errors and
  hints are linked with `aria-describedby`/`aria-invalid`.
- Architecture, database, API, operations, deployment, security, release and
  testing documentation, with verified screenshots.

### Changed

- Hosting documentation and configuration target Render + Neon; Railway-specific
  service configuration and the Railway CORS wildcard were removed.
- The proxy-header setting is now provider-neutral (`TRUST_PROXY_HEADERS`).
- nginx overwrites `X-Real-IP` with the immediate peer address and the Docker
  health check probes the proxied readiness endpoint.
- Vite reads the repository-root `.env`, matching the documented single-file
  configuration.

### Fixed

- Demo credentials are only shown and prefilled when the backend reports demo
  data enabled; the login redirect rejects protocol-relative targets.
- Product low-stock badges use the server's `is_low_stock`, and archive/restore
  is permission-gated.
- Inventory ledger and purchase-history exports honour the active filters.
- Changing an adjustment away from Damage resets its direction; reorder
  thresholds reject negative values.
- Purchase-order progress connectors and receive/pick modal state now reflect
  the current server state; the create-order warehouse defaults after loading.
- Purchase-order updates reject duplicate products, and receipts pre-lock
  inventory rows in product order to avoid deadlocks.
- Login verification runs a dummy hash for unknown emails to avoid a timing
  oracle; CSV exports neutralise spreadsheet formula prefixes.
- Password changes and administrator resets increment a per-user token version,
  immediately invalidating previously issued JWTs.
- Concurrent duplicate creates that pass the application check now return `409`
  instead of `500` when the database unique constraint fires.
- Shipment and best-seller bar charts formatted counts as currency.

### Security

- Production startup rejects the development JWT secret or a secret shorter than
  32 characters, default database credentials and demo seeding.
- Exact-origin CORS replaces the provider-wide Railway regex.

## [1.0.0] - 2026-12-02

### Added

- Initial release: multi-warehouse inventory, transactional reservations,
  sales orders, fulfillment (pick/pack/ship/deliver), stock transfers, purchase
  orders with partial receiving, dashboards, reports and CSV exports.
- FastAPI + SQLAlchemy 2 + Alembic backend, React 19 + TypeScript frontend,
  PostgreSQL 16, Docker Compose, demo seed data and role-based access control.
