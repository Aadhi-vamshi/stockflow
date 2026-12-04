# StockFlow

**Smart inventory. Reliable fulfillment. Complete visibility.**

A production-shaped inventory and order fulfillment platform for multi-warehouse
operations. Stock is reserved transactionally, every change lands in an
append-only ledger, and order, transfer and purchasing workflows are enforced by
server-side state machines.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-E2E-2EAD33?logo=playwright&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)

![StockFlow dashboard](docs/screenshots/dashboard.png)

## Why this project exists

Most portfolio CRUD apps stop at tables and forms. StockFlow focuses on the hard
part of operations software: **not selling stock you do not have**.

- Row-level locking (`SELECT … FOR UPDATE`) in deterministic order prevents
  overselling under concurrent checkouts.
- Reservations, shipments, transfers and receipts all reconcile through one
  immutable movement ledger.
- Order creation is idempotent, so a double-click or network retry cannot reserve
  stock twice.
- Invalid transitions are rejected by the API, not just hidden in the UI.

## Live demo

The production application is hosted on Render, with PostgreSQL provided by Neon.

| Service | URL |
| --- | --- |
| Frontend | https://stockflow-frontend-y8oy.onrender.com |
| API | https://stockflow-api-fo80.onrender.com |
| Swagger UI | https://stockflow-api-fo80.onrender.com/api/docs |

### Recruiter access

For recruiter access inquiries or a project walkthrough, please contact me through [my GitHub profile](https://github.com/Aadhi-vamshi). Public demo credentials are intentionally not published.

## Feature tour

### Operations dashboard
Live inventory value, available-to-sell, open orders, revenue trend, pipeline
distribution, low-stock attention, warehouse performance and recent movements.

![Dashboard](docs/screenshots/dashboard.png)

### Sales orders and fulfillment
Create an order, reserve stock atomically, confirm it, then pick, pack, ship and
deliver. Stock is deducted exactly once, at shipment.

| Orders | Order detail |
| --- | --- |
| ![Orders](docs/screenshots/orders.png) | ![Order detail](docs/screenshots/order-detail.png) |

### Multi-warehouse inventory
Per-warehouse on-hand, reserved and available quantities, minimum stock levels,
low-stock filtering, manual adjustments and an append-only ledger.

![Inventory](docs/screenshots/inventory.png)

### Stock transfers
Request → approve (reserve) → dispatch (remove from source) → receive (add to
destination). In-transit stock is never double counted.

![Transfers](docs/screenshots/transfers.png)

### Purchasing
Draft → submit → approve → partial or full receipt, with stock and movement
records created on receipt.

![Purchase order detail](docs/screenshots/purchase-order-detail.png)

### Reports and analytics
Inventory valuation, best sellers, order volume, purchase history, fulfillment
and warehouse performance, plus CSV exports.

![Reports](docs/screenshots/reports.png)

### More screens

| Products | Purchase orders |
| --- | --- |
| ![Products](docs/screenshots/products.png) | ![Purchase orders](docs/screenshots/purchase-orders.png) |

| Fulfillment | Activity audit |
| --- | --- |
| ![Fulfillment](docs/screenshots/fulfillment.png) | ![Activity](docs/screenshots/activity.png) |

| Settings | |
| --- | --- |
| ![Settings](docs/screenshots/settings.png) | |

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>React 19 SPA] -->|HTTPS| N[nginx<br/>static + /api proxy]
    N -->|same-origin /api| A[FastAPI<br/>modular monolith]
    A -->|SQLAlchemy + psycopg| P[(PostgreSQL 16)]
    A --> L[Structured logs<br/>request ids]
```

| Layer | Stack |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, TanStack Router & Query, Tailwind CSS 3.4, Recharts |
| Backend | FastAPI, SQLAlchemy 2 (sync), Pydantic 2, Alembic, PyJWT, Argon2 |
| Database | PostgreSQL 16 with check constraints, row locks and native sequences |
| Testing | Pytest (75 tests), Playwright (17 E2E tests), Ruff, Biome, TypeScript |
| Delivery | Docker Compose, nginx, GitHub Actions, Render, Neon |

Deep dives: [architecture](docs/ARCHITECTURE.md) ·
[database](docs/DATABASE.md) · [API](docs/API.md) ·
[operations](docs/OPERATIONS.md) · [deployment](docs/DEPLOYMENT.md) ·
[security](docs/SECURITY.md) · [testing](docs/TESTING.md) ·
[release process](docs/RELEASE.md).

## Repository layout

```text
stockflow/
├── backend/
│   ├── app/
│   │   ├── api/routes/        HTTP endpoints
│   │   ├── core/              config, security, permissions, errors
│   │   ├── models/            SQLAlchemy models
│   │   ├── schemas/           Pydantic contracts
│   │   ├── services/          transactions and domain rules
│   │   ├── main.py            app factory, middleware, health probes
│   │   └── seed.py            guarded demo seed
│   ├── alembic/               schema migrations
│   ├── scripts/e2e_start.py   isolated E2E database + API runner
│   └── tests/                 Pytest suite
├── frontend/
│   ├── e2e/                   Playwright specs and helpers
│   ├── src/pages/             feature pages
│   ├── src/lib/               API client, hooks, auth, formatting
│   ├── Dockerfile             multi-stage build + nginx
│   └── playwright.config.ts   starts API and Vite automatically
├── docs/                      architecture, API, ops, screenshots
├── .github/workflows/ci.yml   backend, frontend and E2E jobs
└── docker-compose.yml         PostgreSQL + API + frontend
```

## Quick start

### Docker Compose

```cmd
copy .env.example .env
docker compose up --build -d
docker compose ps
```

- App: `http://localhost:8090`
- API docs: `http://localhost:8000/api/docs`
- PostgreSQL: `localhost:55432`

The backend runs migrations on boot and seeds demo data only when both
`SEED_DEMO_DATA=true` and `ALLOW_DEMO_SEED=true`; production rejects either flag.

### Manual development (Windows CMD)

```cmd
copy .env.example .env
docker compose up -d db

cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
.venv\Scripts\python.exe -m alembic upgrade head
.venv\Scripts\python.exe -m app.seed
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

In a second terminal:

```cmd
cd frontend
npm ci
npm run dev
```

Vite runs on `http://localhost:5173` and reads the repository-root `.env`, so the
same `VITE_PROXY_TARGET` (default `http://127.0.0.1:8000`) and `VITE_API_URL`
values work for both Docker and manual development.

`python -m app.seed` only runs when `ALLOW_DEMO_SEED=true`; the example file
enables it for local development.

## API

OpenAPI is generated from the code: `/api/docs`, `/api/openapi.json`.

```cmd
curl.exe -s -X POST http://localhost:8000/api/auth/login ^
  -H "Content-Type: application/json" ^
  -d "{\"email\":\"your-email@example.com\",\"password\":\"YOUR_PASSWORD\"}"

curl.exe -s http://localhost:8000/api/orders ^
  -H "Authorization: Bearer <token>"
```

Key guarantees:

- `X-Idempotency-Key` on `POST /api/orders` replays the original order instead of
  reserving stock twice.
- `409` responses carry a machine-readable `code` such as `insufficient_stock` or
  `invalid_transition`.
- Every response includes `X-Request-ID`; production logs are structured JSON.

Full endpoint reference: [docs/API.md](docs/API.md).

## Deployment

Local development uses Docker Compose with PostgreSQL, the API and nginx serving
the SPA on `http://localhost:8090`; nginx proxies `/api` to the backend on the
same origin.

The public deployment uses:

| Component | Platform | Notes |
| --- | --- | --- |
| Frontend | Render static site | Built from `frontend` with `VITE_API_URL` set to the API origin |
| API | Render Docker service | Runs `alembic upgrade head` before uvicorn; health path `/api/health/ready` |
| Database | Neon PostgreSQL | Private `DATABASE_URL`; point-in-time restore and branches |

Production keeps demo seeding disabled and uses a unique `JWT_SECRET` and
non-default database credentials. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
and [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Testing

```cmd
cd backend
.venv\Scripts\python.exe -m pytest -q

cd ..\frontend
npm run e2e
```

Latest verified local results:

| Suite | Result |
| --- | --- |
| Backend Pytest | **75 passed** (~77s, one third-party deprecation warning) |
| Playwright E2E | **17 passed** (Chromium, isolated `stockflow_e2e` database) |
| Ruff lint + format | Clean |
| Biome lint | Clean (37 files) |
| TypeScript + Vite build | Passed |
| Docker Compose | Built; db/backend/frontend healthy; proxy smoke passed |

The E2E runner refuses any database not ending in `_e2e` or `_test`, starts the
API and Vite on dedicated ports, and never touches development data. See
[docs/TESTING.md](docs/TESTING.md).

## Security

Argon2 password hashing, HS256 JWTs with password-change revocation, route-level
RBAC, Pydantic validation, bound SQL parameters, nginx security headers
(including a CSP) in the Docker topology, exact-origin CORS, persistent login
rate limiting, idempotency and an audit trail. Production startup rejects the
development JWT secret, default database credentials and demo seeding.

Remaining trade-offs (no MFA, refresh tokens or server-side logout) are listed
honestly in [docs/SECURITY.md](docs/SECURITY.md).

## Accessibility

- Skip-to-content link and a single `<main>` landmark.
- Modals use `role="dialog"`, `aria-modal`, labelled titles, initial focus, a
  Tab focus trap, Escape to close, and focus restoration.
- Form fields are associated with labels; errors and hints are linked with
  `aria-describedby` and `aria-invalid`, and table headers use `scope="col"`.
- Icon-only controls have accessible names; error toasts use an assertive live
  region.
- Status is communicated with text as well as colour.

No automated axe or visual regression suite is configured yet.

## Limitations

- Single currency (INR) and integer stock quantities.
- No email, carrier webhooks or background jobs; the app is request/response.
- No multi-tenancy or organisation isolation.
- Demo seed data is fictional and available only when demo seeding is explicitly
  enabled outside production.
- Analytics are computed synchronously from PostgreSQL; a read replica or
  warehouse would be the next step at larger scale.

## Roadmap

- MFA, refresh tokens and server-side session revocation.
- Email notifications and carrier webhook ingestion.
- Automated accessibility (axe) and visual regression checks.
- Background reporting jobs and a read replica.
- Barcode scanning for picking.

## License

MIT — see [LICENSE](LICENSE).
