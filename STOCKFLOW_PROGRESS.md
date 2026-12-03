# StockFlow progress

_Last updated: 2026-12-02 (power-loss checkpoint)_

## Status at a glance

| Area | Status |
| --- | --- |
| Backend implementation | Verified locally |
| Frontend implementation | Verified locally |
| Backend tests | **58 passed** (48 API + 10 system/config) |
| Frontend gates | **Passed** (typecheck, Biome lint, production build) |
| End-to-end tests | **17 passed** |
| Backup / restore validation | **Verified on isolated DB** |
| Docker Compose images | **Verified** — built, healthy, smoke-tested |
| GitHub publication | Blocked — requires explicit approval |
| Railway deployment | Blocked — Railway CLI not installed / account login needed |
| Deployed acceptance test | Not started |

## Completed and verified

### Backend
- FastAPI backend: auth, RBAC, catalogue, inventory, orders, fulfillment,
  transfers, purchasing, analytics, CSV exports, audit log, idempotency.
- PostgreSQL schema with Alembic migration, check constraints, native sequences
  and deterministic row locking.
- Health probes: `/api/health/live`, `/api/health/ready`, `/api/health`.
- Structured JSON logging (`LOG_FORMAT=json`) and `X-Request-ID` correlation.
- Production JWT-secret fail-fast guard.
- Demo seed (16 products, 10 orders after E2E/dev runs, 5 POs, 4 transfers,
  8 customers, 5 users).

### Frontend
- React app with 15 routes, responsive shell, modals, toasts and reports.
- Modal focus trap, focus restore, Escape handling, skip-to-content link.
- Modal effect refactored to depend only on `open`, preventing focus resets when
  the parent re-renders.
- Chart count formatting fixed (shipments / best sellers no longer show ₹).

### Tests
- Backend suite: **58 passed**, 1 third-party Starlette/httpx deprecation warning.
  - New `backend/tests/test_system.py` covers liveness, readiness, health alias,
    request-id echo/generation, security headers, production JWT guard,
    database URL normalisation and log-format validation.
- Playwright: **17 passed** in ~1.0 min (Chromium, isolated `stockflow_e2e` DB).
- Ruff check/format: clean (68 files).

### Backup / restore validation (verified)
- Dump: `docker exec stockflow-db pg_dump -U stockflow -Fc -d stockflow -f /tmp/stockflow.dump`
- Restored into isolated DB `stockflow_restore_check_20261202`.
- Counts matched source exactly:
  - 16 products, 10 orders, 67 inventory movements, 5 users.
  - `alembic_version` = `e9893c3637e1` on both.
- API smoke against restored DB on port 8003: login 200, `/api/auth/me` 200,
  `/api/dashboard` 200, `/api/orders` 200 (10 orders).
- The verification database was **not dropped** (non-destructive policy). Remove
  it only with explicit approval.

### Packaging / configuration
- **Docker Compose stack verified**: `docker compose build` and `up -d` succeeded;
  `stockflow-db`, `stockflow-backend` and `stockflow-frontend` are healthy.
  - Backend readiness `200` on `localhost:8000/api/health/ready`.
  - Frontend `200` on `localhost:8090`.
  - Same-origin proxy `200` on `localhost:8090/api/health/ready`.
  - Proxy login, `/auth/me`, `/dashboard`, `/orders` all `200`; SPA fallback for
    `/orders` serves `index.html`.
- Frontend nginx now listens on `${PORT}` (default `80`) so Railway can inject its
  port; rebuilt and re-verified locally.
- Added `backend/railway.json` and `frontend/railway.json` with Dockerfile build
  and healthcheck settings.
- Frontend host port changed **8080 → 8090** because `opspilot_prod_frontend`
  already owns 8080. Compose CORS default and docs updated.
- `.env.example` documents `POSTGRES_PORT=55432`, `BACKEND_PORT=8000`,
  `FRONTEND_PORT=8090`.
- `docker compose config --quiet` passes.
- Backend and frontend Dockerfiles, nginx same-origin `/api` proxy, and
  `.dockerignore` files are present.

### Documentation and assets
- `README.md`, `CHANGELOG.md`, `LICENSE`, `STOCKFLOW_PROGRESS.md`.
- `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`,
  `docs/OPERATIONS.md`, `docs/DEPLOYMENT.md`, `docs/SECURITY.md`,
  `docs/RELEASE.md`, `docs/TESTING.md`.
- 12 real screenshots in `docs/screenshots/`.
- `.github/workflows/ci.yml` with backend, frontend and E2E jobs.

## Blocked / not verified

- **GitHub publication** is not started: no remote exists and nothing is
  staged/committed beyond `d3d1bee`. Requires explicit approval of the final
  repository state.
- **Railway deployment** is not started: the Railway CLI is not installed and no
  account session is available. Install/login is required.
- Railway public acceptance test not started.
- No cross-browser matrix, axe/visual regression, load test, or coverage gate.
- Known limitations: single currency (INR), integer quantities, no background
  jobs, no MFA/rate limiting, JWT in `localStorage`, no CSP, no multi-tenancy.

## Git state at checkpoint

- Last commit: `d3d1bee feat(backend): StockFlow API with auth, inventory, orders and concurrency-safe reservations`
- No remote configured.
- Nothing staged/committed/pushed since `d3d1bee`.
- Modified: `.env.example`, `.gitignore`, `backend/app/core/config.py`,
  `backend/app/main.py`, `backend/app/schemas/sales.py`,
  `backend/tests/test_fulfillment.py`, `docker-compose.yml`.
- Untracked: `.github/`, `CHANGELOG.md`, `LICENSE`, `README.md`,
  `STOCKFLOW_PROGRESS.md`, `backend/.dockerignore`, `backend/railway.json`,
  `backend/scripts/`, `docs/`, `frontend/`, `backend/tests/test_system.py`.
- GitHub CLI authenticated as `Aadhi-vamshi` (repo + workflow scopes).
- Railway CLI not installed.

## Exact resume steps

Run from `C:\Users\vamsh\Documents\software-engineering-portfolio\stockflow`.

1. Local gates (already green; re-run if code changes):
   ```cmd
   cd backend
   .venv\Scripts\python.exe -m ruff check .
   .venv\Scripts\python.exe -m ruff format --check .
   .venv\Scripts\python.exe -m pytest -q

   cd ..\frontend
   npm run typecheck
   npm run lint
   npm run build
   npx playwright test --reporter=line
   ```
2. Docker stack (already built and verified; re-run if images change):
   ```cmd
   cd ..
   docker compose config --quiet
   docker compose build
   docker compose up -d
   docker compose ps
   curl.exe -s http://localhost:8000/api/health/ready
   curl.exe -s -o NUL -w "%%{http_code}" http://localhost:8090/
   ```
3. Optional cleanup of the restore-check database (requires approval):
   ```cmd
   docker exec stockflow-db dropdb -U stockflow stockflow_restore_check_20261202
   ```
4. Review the full diff and file list; do not stage/commit until approved:
   ```cmd
   git status --short
   git diff
   git diff --stat
   ```
5. After explicit approval: create the GitHub repository, push `main`, confirm CI.
6. Install and authenticate the Railway CLI (requires the user's browser login):
   ```cmd
   npm install -g @railway/cli
   railway login
   railway whoami
   ```
7. Create the Railway project and PostgreSQL, then the backend and frontend
   services using `backend/railway.json` and `frontend/railway.json`. Set
   `ENVIRONMENT=production`, a unique `JWT_SECRET`, `LOG_FORMAT=json`,
   `SEED_DEMO_DATA=true`, `ALLOW_DEMO_SEED=true` for the demo, and
   `BACKEND_URL` on the frontend.
8. Run migrations (automatic on backend boot), verify readiness and public URLs,
   then run the deployed acceptance test (login → order → pick/pack/ship/deliver
   → reports).
9. Update README/progress/CHANGELOG with real URLs, CI status and final results.

## Current task at checkpoint

Local implementation, tests, documentation and Docker packaging are complete and
verified. The next action is reviewing the final diff and requesting approval to
commit, publish to GitHub and deploy to Railway.

## Safety notes

- No database resets, volume deletions or drops were performed.
- OpsPilot and SignalDesk containers, ports and data were not touched.
- StockFlow dev DB remains `stockflow` on `localhost:55432`; E2E uses
  `stockflow_e2e`; restore validation uses `stockflow_restore_check_20261202`.
