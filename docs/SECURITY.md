# Security

## Authentication

- Passwords are hashed with **Argon2** via `pwdlib`; plaintext passwords are never
  stored or logged.
- Sessions are **HS256 JWTs** signed with `JWT_SECRET`. Tokens expire after
  `ACCESS_TOKEN_EXPIRE_MINUTES` (720 minutes by default) and carry a per-user
  `ver` claim. A password change or administrator reset increments
  `users.token_version`, so every previously issued token is rejected.
- Login is audited (`auth.login`) with the user id and email.
- Production refuses to start with the development JWT secret or a secret shorter
  than 32 characters.

## Authorisation

Permissions are declared in `app/core/permissions.py` and enforced by FastAPI
dependencies on every route. The `admin` role bypasses checks; other roles receive
explicit permission lists. Stored role permissions are used for display and
seeding, while route dependencies remain the source of truth.

Self-protection rules: a user cannot change their own role or deactivate their own
account. Deactivation is a soft delete (`is_active = false`).

## Input and output

- Pydantic validates every request body, query parameter and path id.
- SQLAlchemy uses bound parameters; no SQL string interpolation of user input.
- React escapes rendered text by default; the app does not use
  `dangerouslySetInnerHTML`.
- Money is stored as `NUMERIC` and serialised explicitly.
- CSV exports quote values, neutralise spreadsheet formula prefixes (`=`, `+`,
  `-`, `@`, tab, carriage return) and set `Content-Disposition`.

## Transport and headers

The API sets:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Request-ID` for log correlation

nginx adds `nosniff`, `X-Frame-Options: DENY`, a referrer policy, a permissions
policy and a CSP (`frame-ancestors 'none'`, no inline scripts) to the static
frontend, including hashed assets. HTTPS is terminated by Render.

`TRUST_PROXY_HEADERS` controls whether the backend reads `X-Real-IP` for client
identification. Keep it `false` in production unless the platform proxy is known
to overwrite that header with the real client address. The bundled Docker Compose
nginx overwrites it with `$remote_addr`, so Compose enables the setting. On a
directly reachable backend, a client-supplied header must never be trusted.
Because the production backend is public on Render, verify the platform's header
behaviour before enabling it; otherwise login rate limiting buckets requests by
the edge address.

## CORS

Allowed origins come from `CORS_ORIGINS` and are matched exactly; no wildcard or
provider-wide regex is enabled. In Docker Compose the frontend proxies `/api` on
the same origin, so CORS is not involved. In the Render deployment the frontend
calls the API origin directly, so `CORS_ORIGINS` must contain the exact frontend
origin.

## Idempotency and audit

Order creation requires an optional `X-Idempotency-Key`. The unique
`(user_id, endpoint, key)` row makes duplicate submissions safe and the original
order is replayed instead of reserving stock twice. Mutating operations write an
`audit_logs` entry with actor, action, entity and JSON details. Database unique
constraints remain the final guard against concurrent duplicate creates; an
`IntegrityError` is rolled back and returned as `409` instead of a `500`.

## Known limitations

| Area | Status |
| --- | --- |
| Rate limiting / brute-force lockout | Implemented for login: 5 failed attempts per normalized email + client IP and 30 per IP within a 15-minute window; a threshold breach triggers a 15-minute temporary block. No permanent account lockout. Identifiers are HMAC-SHA256 hashed; raw emails and IPs are not stored in the rate-limit table. |
| Password reset by email | Not implemented; administrators reset passwords. |
| MFA | Not implemented. |
| Refresh tokens / session revocation | Stateless JWTs. Password changes and administrator resets revoke a user's existing tokens through `token_version`; rotating `JWT_SECRET` invalidates every session. Logout is audit-only. |
| Token storage | JWT is stored in `localStorage`, which is readable by any XSS. A hardened deployment should use httpOnly cookies with CSRF protection. |
| CSP | Configured in nginx for the Docker frontend (inline styles allowed for charts); API responses are JSON with `nosniff`. On Render, response headers are configured in the service dashboard; see [DEPLOYMENT.md](DEPLOYMENT.md). |
| Dependency scanning | `npm audit` and `pip-audit` are run during release review, but no automated SCA job is configured in CI. |
| Field-level encryption | Not implemented; rely on database disk encryption. |

## Reporting

For this portfolio project, open a private security advisory or contact the
repository owner. Do not include real customer data in reports.

## Deployment checklist

- [ ] Unique `JWT_SECRET` of at least 32 characters.
- [ ] `ENVIRONMENT=production`.
- [ ] Demo seeding disabled in production (`SEED_DEMO_DATA=false`,
      `ALLOW_DEMO_SEED=false`).
- [ ] Database credentials scoped to the application.
- [ ] HTTPS enforced by the platform.
- [ ] Backups enabled and a restore validated.
- [ ] `LOG_FORMAT=json` and log retention configured.
