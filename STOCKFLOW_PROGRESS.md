# StockFlow progress

_Last updated: 2026-12-04_

## Status at a glance

| Area | Status |
| --- | --- |
| Backend implementation | Complete |
| Frontend implementation | Complete |
| Backend tests | **75 passed** locally |
| Backend lint/format | Ruff clean |
| Frontend gates | Typecheck, Biome and production build verified |
| End-to-end tests | **17 passed** locally and in GitHub Actions |
| Backup / restore validation | Verified on isolated databases |
| Docker Compose stack | Verified locally |
| GitHub publication | `main` published at `Aadhi-vamshi/stockflow` |
| CI | All three jobs green on the release commit |
| Hosted deployment | Render frontend + API, Neon PostgreSQL, version 1.1.0 verified |

## Verified

### Backend

- FastAPI API: authentication with persistent login rate limiting, RBAC,
  catalogue, inventory, orders, fulfillment, transfers, purchasing, analytics,
  CSV exports, audit log and idempotency.
- PostgreSQL schema managed by Alembic, with check constraints, native document
  sequences and deterministic row locking.
- Health probes: `/api/health/live`, `/api/health/ready`, `/api/health`, plus a
  public `/api/system/public` configuration endpoint.
- Structured JSON logging (`LOG_FORMAT=json`) and `X-Request-ID` correlation.
- Production fail-fast guards for the JWT secret, default database credentials
  and demo seeding.
- Password changes and administrator password resets invalidate previously
  issued JWTs through a per-user token version.

### Frontend

- React application with the operations shell, modals, toasts and reports.
- Accessible forms, focus management, skip-to-content link and error live
  regions.
- Demo credentials are shown and prefilled only when the backend reports demo
  data enabled.

### Tests

- Backend suite: **75 passed**, one third-party Starlette/httpx deprecation
  warning.
- Playwright: 17 tests against an isolated `stockflow_e2e` database.
- Alembic migration chain applied to a fresh database with `alembic check`
  reporting no drift.

### Backup / restore validation

- A clean restore into an isolated database matched the source row counts and
  schema head.
- All constraints and sequences were validated.
- `pg_restore --clean` without `--if-exists` emits expected drop errors on an
  empty target; use `--clean --if-exists`.

### Packaging

- Backend and frontend Dockerfiles, nginx same-origin `/api` proxy, health
  checks and `.dockerignore` files.
- `docker compose config --quiet` passes.
- Frontend host port is `8090` because another local project owns `8080`.

## Hosted deployment

| Component | URL |
| --- | --- |
| Frontend | `https://stockflow-frontend-y8oy.onrender.com` |
| API | `https://stockflow-api-fo80.onrender.com` |
| Swagger UI | `https://stockflow-api-fo80.onrender.com/api/docs` |
| Readiness | `https://stockflow-api-fo80.onrender.com/api/health/ready` |

Production keeps demo seeding disabled and uses a unique `JWT_SECRET` and
private Neon credentials.

Verified on 2026-12-04 against the release commit `426083a`:

- `GET /api/system/public` returned `{"version":"1.1.0","demo_data_enabled":false}`.
- Frontend root, `/api/docs` and `/api/health/ready` returned `200`.
- The production bundle contains the API origin and the 1.1.0 footer.
- Login page hides demo accounts and the demo badge, as intended.
- A bad login returned `401`; CORS preflight returned the exact frontend origin.
- GitHub Actions run `47272662566` passed backend, frontend and Playwright jobs.

The Render static site still needs the dashboard SPA rewrite (`/*` to
`/index.html`) and response headers documented in
[DEPLOYMENT.md](docs/DEPLOYMENT.md#render-spa-rewrite-required). Until the
rewrite is saved, direct visits or refreshes on `/login`, `/orders` and other
client routes return `404`, while the root URL works.

## Known limitations

- Single currency (INR) and integer quantities.
- No MFA, refresh tokens or server-side logout.
- No background jobs, email notifications or carrier webhook ingestion.
- No multi-tenancy or organisation isolation.
- No cross-browser matrix, load test or coverage gate.
- Render static-site rewrites and security headers are dashboard settings and
  are not stored in the repository; the SPA deep-link rewrite still has to be
  applied and verified there.
- Render free instances cold-start slowly after idling.

## Safety notes

- No production database resets or volume deletions were performed.
- Verification against hosted services is read-only.
- OpsPilot and SignalDesk containers, ports and data were not touched.
- Isolated databases used for restore and migration checks are retained.
