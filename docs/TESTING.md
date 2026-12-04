# Testing

Three layers, all runnable locally and in CI.

## 1. Backend API tests — Pytest

75 tests cover authentication, RBAC, catalogue, inventory, orders,
fulfillment, transfers, purchasing, reports, rate limiting, system probes and
concurrency. The suite runs
against a dedicated PostgreSQL database (`stockflow_test` by default) and builds
the schema from the SQLAlchemy metadata, so it is independent of the development
database.

```cmd
cd backend
.venv\Scripts\python.exe -m pytest -q
```

Latest verified result: **75 passed** in about 77 seconds (one third-party
Starlette/httpx deprecation warning).

Coverage highlights:

| File | Focus |
| --- | --- |
| `test_auth.py` | Login, bad credentials, profile, password change, token revocation, RBAC |
| `test_catalog.py` | Products, categories, warehouses, archive/restore |
| `test_inventory.py` | Adjustments, negative stock guards, movement ledger |
| `test_orders.py` | Creation, reservation, cancellation, idempotency, status machine |
| `test_fulfillment.py` | Pick/pack/ship/deliver, duplicate pick regression |
| `test_transfers.py` | Reserve → dispatch → receive, cancel and invalid transitions |
| `test_purchases.py` | Draft → approve → partial/full receipt |
| `test_reports.py` | Dashboard, report shapes, CSV exports and formula neutralisation |
| `test_login_rate_limit.py` | Per-email/IP buckets, 429 responses, successful-login reset |
| `test_system.py` | Liveness/readiness, request ids, security headers, production guards |
| `test_concurrency.py` | Competing reservations cannot oversell stock |

## 2. End-to-end tests — Playwright

17 tests drive the real UI against a real API and database:

| Spec | Covers |
| --- | --- |
| `auth.spec.ts` | Redirect, invalid login, session restore, logout |
| `navigation.spec.ts` | Dashboard data, every module renders, sidebar navigation |
| `inventory.spec.ts` | Manual adjustment through the UI, negative-stock guard |
| `orders.spec.ts` | Create in UI, reservation, confirm, cancel, insufficient stock |
| `fulfillment.spec.ts` | Pick → pack → ship → deliver, stock deducted once |
| `transfers.spec.ts` | Request → approve → dispatch → receive, invalid dispatch |
| `purchase-orders.spec.ts` | Create → submit → approve → receive, draft guard |

Latest verified result: **17 passed** in about 1.6 minutes on Chromium.

Run:

```cmd
cd frontend
npm run e2e
```

### Isolation guarantees

- Playwright starts `backend/scripts/e2e_start.py`, which **refuses any database
  name not ending in `_e2e` or `_test`**.
- The script creates the database if missing, runs Alembic, then seeds demo data
  once. It never resets the development database.
- The API runs on port `8002` and Vite on `5174`; both are started and stopped by
  the test runner. No manual servers are required.
- Tests create their own products with unique SKUs and assert on API state, so
  they are idempotent across runs.

Override with `E2E_DATABASE_URL`, `E2E_BACKEND_PORT`, `E2E_FRONTEND_PORT` or
`E2E_PYTHON`.

### Failure artefacts

Failed runs write traces, screenshots and video to `frontend/test-results/`, and
an HTML report to `frontend/playwright-report/`. Open the report with:

```cmd
npx playwright show-report
```

## 3. Static quality gates

```cmd
cd backend
.venv\Scripts\python.exe -m ruff check .
.venv\Scripts\python.exe -m ruff format --check .

cd ..\frontend
npm run typecheck
npm run lint
npm run build
```

## CI

`.github/workflows/ci.yml` runs the backend, frontend and E2E jobs with
PostgreSQL 16 service containers. The backend job also applies the Alembic
migration chain to a fresh database so migration drift is caught. Playwright
reports are uploaded on failure.

## Known gaps

- No visual regression or cross-browser matrix (Chromium only).
- No load testing; concurrency is covered at the transaction level, not at scale.
- Accessibility is reviewed manually; no automated axe checks yet.
- No mutation or coverage threshold enforcement.
