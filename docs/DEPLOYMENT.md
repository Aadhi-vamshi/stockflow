# Deployment

Two supported paths: Docker Compose for a self-contained environment, and
Railway for the public portfolio deployment.

## Docker Compose (recommended for local verification)

```cmd
copy .env.example .env
docker compose up --build -d
docker compose ps
```

- Frontend: `http://localhost:8090`
- API: `http://localhost:8000/api/docs`
- PostgreSQL: `localhost:55432` (host) → `5432` (container)

The backend container runs `alembic upgrade head` before uvicorn. Demo seeding is
controlled by `SEED_DEMO_DATA` / `ALLOW_DEMO_SEED`; it is idempotent and skips a
database that already has users.

Tear down without deleting data:

```cmd
docker compose down
```

Deleting the named volume is destructive and requires explicit approval.

## Railway

Railway runs three services in one project: PostgreSQL, backend, frontend.

### 1. PostgreSQL

Add the **PostgreSQL** plugin. Railway exposes `DATABASE_URL` to services in the
same project. The backend normalises `postgres://` and `postgresql://` URLs to
`postgresql+psycopg://` automatically.

### 2. Backend service

- Source: this repository, root directory `backend`.
- Builder: Dockerfile (`backend/Dockerfile`), configured by
  `backend/railway.json`.
- Health check path: `/api/health/ready`.
- Networking: generate a public domain only if you want direct API access; the
  frontend proxies through the private network.

Variables:

| Variable | Value |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | reference to the PostgreSQL service |
| `JWT_SECRET` | `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `720` (or shorter) |
| `LOG_LEVEL` | `info` |
| `LOG_FORMAT` | `json` |
| `CORS_ORIGINS` | public frontend origin (only needed for split origins) |
| `TRUST_RAILWAY_PROXY_HEADERS` | `false` by default; set `true` only when backend traffic is restricted to the trusted Railway frontend proxy |
| `SEED_DEMO_DATA` | `false` (required in production) |
| `ALLOW_DEMO_SEED` | `false` (required in production) |

Use unique, non-default PostgreSQL credentials. Production startup rejects the
default `stockflow` database username/password and refuses to start if either
demo-seeding flag is enabled. Keep demo data in a separate, isolated
non-production environment.

The container start command is:

```sh
alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
```

Migrations therefore run on every deploy. Review migrations before merging; the
release checklist in [RELEASE.md](RELEASE.md) covers this.

### 3. Frontend service

- Source: this repository, root directory `frontend`.
- Builder: Dockerfile (`frontend/Dockerfile`), configured by
  `frontend/railway.json`.
- Health check path: `/`.

Variables:

| Variable | Value |
| --- | --- |
| `BACKEND_URL` | backend private URL, e.g. `http://stockflow-backend.railway.internal:8000` |
| `PORT` | injected by Railway; the image defaults to `80` |

nginx listens on `${PORT}`, renders `${BACKEND_URL}` at container start, and
proxies `/api` to the backend, so the browser stays same-origin. Generate a
public domain for this service.

Keep `TRUST_RAILWAY_PROXY_HEADERS=false` by default. Enable it only when the backend is not publicly exposed and every service that can reach it over Railway private networking is trusted. Railway public-edge requests sanitize `X-Real-IP`, but private-network callers may supply their own headers. When enabled, the backend uses `X-Real-IP` for login rate-limit client identification. Do not assume private networking restricts access to the frontend alone.

### 4. Verify deployment

Demo seeding is disabled in production. Do not run `python -m app.seed` on the
production backend; the command is intentionally refused by the application.
Prepare and test portfolio demo data only in a separate, isolated
non-production environment with its own database and credentials.

Verify production health:

```cmd
curl.exe -s https://<backend-domain>/api/health/ready
curl.exe -s -o NUL -w "%%{http_code}" https://<frontend-domain>/
```

After health checks pass, verify authentication and the order-to-delivery
workflow using an appropriately provisioned production account.

## Environment matrix

| Variable | Development | Test/E2E | Production |
| --- | --- | --- | --- |
| `ENVIRONMENT` | `development` | `test` | `production` |
| `JWT_SECRET` | dev default | fixed test secret | unique, ≥ 32 chars |
| `SEED_DEMO_DATA` | optional | `false` (script seeds) | `false` (required) |
| `ALLOW_DEMO_SEED` | optional | `true` | `false` (required) |
| `LOG_FORMAT` | `text` | `text` | `json` |
| `CORS_ORIGINS` | localhost origins | E2E origins | public frontend |
| `TRUST_RAILWAY_PROXY_HEADERS` | `false` | `false` | `false` by default; enable only behind trusted frontend proxy |

Production startup **fails fast** if `JWT_SECRET` is the development default or
shorter than 32 characters, if the database uses the default StockFlow
credentials, or if either demo-seeding flag is enabled.

## CI/CD

`.github/workflows/ci.yml` runs on every push and pull request:

1. Backend lint, format check and Pytest against PostgreSQL 16.
2. Frontend typecheck, Biome lint and production build.
3. Playwright E2E against an isolated `stockflow_e2e` database with the API and
   Vite started by the test runner.

Railway can deploy the `main` branch after CI is green. No secrets belong in the
repository; configure them in Railway.
