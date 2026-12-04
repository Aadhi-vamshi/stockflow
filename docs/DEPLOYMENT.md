# Deployment

StockFlow supports local Docker Compose development and a hosted portfolio deployment
using Render for the application and Neon for PostgreSQL.

## Docker Compose (local)

From the repository root:

```cmd
copy .env.example .env
docker compose up --build -d
docker compose ps
```

- Frontend: `http://localhost:8090`
- API: `http://localhost:8000/api/docs`
- PostgreSQL: `localhost:55432` (host) to `5432` (container)

The backend runs `alembic upgrade head` before starting the API. Demo seeding is
controlled by `SEED_DEMO_DATA` and `ALLOW_DEMO_SEED`. Production must keep both
disabled.

Stop the stack without deleting database data:

```cmd
docker compose down
```

Do not use `docker compose down -v` unless you explicitly intend to delete the
local database volume.

## Hosted deployment: Render + Neon

The public portfolio deployment uses two Render services and a Neon PostgreSQL
database:

| Component | Provider | Configuration |
| --- | --- | --- |
| Frontend | Render | Root `frontend`; build `npm ci && npm run build`; publish `dist` |
| API | Render | Root `backend`; Dockerfile `./Dockerfile`; health path `/api/health/ready` |
| PostgreSQL | Neon | PostgreSQL connection URL stored as a private backend environment variable |

### Backend environment

Configure these in the Render `stockflow-api` service. Keep secret values private.

| Variable | Production setting |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | Private Neon connection URL |
| `JWT_SECRET` | Unique, randomly generated secret of at least 32 characters |
| `SEED_DEMO_DATA` | `false` |
| `ALLOW_DEMO_SEED` | `false` |
| `TRUST_PROXY_HEADERS` | `false` unless the deployment's trusted proxy arrangement has been reviewed |
| `LOG_LEVEL` | `info` |
| `LOG_FORMAT` | `json` |
| `CORS_ORIGINS` | Exact public frontend origin |

Do not commit `.env`, database URLs, JWT secrets, or production credentials.
Do not enable demo seeding on the production database. The application rejects
unsafe production defaults and demo-seeding configuration.

### Frontend environment

Configure the Render frontend service:

| Variable | Production setting |
| --- | --- |
| `VITE_API_URL` | `https://stockflow-api-fo80.onrender.com` |

The deployed frontend is available at
`https://stockflow-frontend-y8oy.onrender.com`. The API is available at
`https://stockflow-api-fo80.onrender.com`.

### Deployment verification

Check backend readiness:

```cmd
curl.exe -i https://stockflow-api-fo80.onrender.com/api/health/ready
```

Check that the frontend responds:

```cmd
curl.exe -I https://stockflow-frontend-y8oy.onrender.com/
```

Then verify sign-in and the key inventory, purchasing, transfer, and order
workflows using an appropriately provisioned account. Do not publish administrator
credentials. If recruiter access is provided, use a separate account with only
the permissions that have been verified for that role.

Render's free services may spin down when idle, so the first request after a period
of inactivity can take longer while the service starts.

### Render SPA rewrite (required)

StockFlow uses client-side routing. On the Render static site, add this rewrite
rule in the service dashboard:

| Action | Source | Destination |
| --- | --- | --- |
| Rewrite | `/*` | `/index.html` |

Without it, `/` loads but direct visits or refreshes on `/login`, `/orders` and
other routes return Render's `404 Not Found`. Render serves an existing file
before applying a rule, so the catch-all rewrite does not affect `/assets/*`.

Rewrite rules and response headers are dashboard settings on Render static
sites; this repository cannot configure them. Verify the rewrite after saving:

```cmd
curl.exe -s -o NUL -w "%{http_code}" https://stockflow-frontend-y8oy.onrender.com/login
```

The expected result is `200`, not `404`.

### Render response headers

The nginx security headers apply to the Docker Compose frontend. Render static
sites configure response headers in the service dashboard (Render does not read
`_headers` files). Add at least:

| Header | Value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://stockflow-api-fo80.onrender.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` |

`connect-src` must include the API origin because the Render frontend calls it
directly. Do not copy the Docker CSP verbatim: its `connect-src 'self'` only
works because nginx proxies `/api` on the same origin.

## Environment matrix

| Variable | Development | Test/E2E | Production |
| --- | --- | --- | --- |
| `ENVIRONMENT` | `development` | `test` | `production` |
| `JWT_SECRET` | Local development value | Test-only value | Unique secret, at least 32 characters |
| `SEED_DEMO_DATA` | Optional | `false` | `false` |
| `ALLOW_DEMO_SEED` | Optional | Test configuration only | `false` |
| `LOG_FORMAT` | `text` | `text` | `json` |
| `CORS_ORIGINS` | Local origins | E2E origins | Exact frontend origin |
| `TRUST_PROXY_HEADERS` | `false` | `false` | `false` unless trusted proxy headers are required |

Production startup must use a strong JWT secret, non-default database credentials,
and disabled demo seeding.

## CI/CD

`.github/workflows/ci.yml` runs on pushes and pull requests. It validates backend
linting and tests, frontend typechecking/linting/build, and the Playwright end-to-end
suite. Render can deploy changes from `main`; verify CI is green before relying on
a deployment. Configure deployment secrets in the hosting provider, never in Git.
