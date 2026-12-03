# Security

## Authentication

- Passwords are hashed with **Argon2** via `pwdlib`; plaintext passwords are never
  stored or logged.
- Sessions are **HS256 JWTs** signed with `JWT_SECRET`. Tokens expire after
  `ACCESS_TOKEN_EXPIRE_MINUTES` (720 minutes by default).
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
- CSV exports escape values and set `Content-Disposition`.

## Transport and headers

The API sets:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Request-ID` for log correlation

nginx adds `nosniff` and a referrer policy to static responses. HTTPS is
terminated by Railway.

When `TRUST_RAILWAY_PROXY_HEADERS=true`, the backend trusts `X-Real-IP` for client identification. Keep it `false` by default. Enable it only when the backend is not publicly exposed and every service able to reach it over Railway private networking is trusted. Private-network callers may supply their own headers, so private networking does not guarantee that requests originate from the frontend.

## CORS

Allowed origins come from `CORS_ORIGINS`. In the Docker/Railway topology the
frontend proxies `/api` on the same origin, so CORS is not needed for normal use.
`https://*.up.railway.app` is allowed to support preview domains.

## Idempotency and audit

Order creation requires an optional `X-Idempotency-Key`. The unique
`(user_id, endpoint, key)` row makes duplicate submissions safe and the original
order is replayed instead of reserving stock twice. Mutating operations write an
`audit_logs` entry with actor, action, entity and JSON details.

## Known limitations

| Area | Status |
| --- | --- |
| Rate limiting / brute-force lockout | Implemented for login: 5 failed attempts per normalized email + client IP and 30 per IP within a 15-minute window; a threshold breach triggers a 15-minute temporary block. No permanent account lockout. Identifiers are HMAC-SHA256 hashed; raw emails and IPs are not stored in the rate-limit table. |
| Password reset by email | Not implemented; administrators reset passwords. |
| MFA | Not implemented. |
| Refresh tokens / server-side revocation | Stateless JWTs; rotating `JWT_SECRET` invalidates all sessions. Logout is audit-only. |
| Token storage | JWT is stored in `localStorage`, which is readable by any XSS. A hardened deployment should use httpOnly cookies with CSRF protection. |
| CSP | Not configured; a strict policy requires auditing inline styles from charts. |
| Dependency scanning | No automated SCA in CI yet; Dependabot is recommended. |
| Field-level encryption | Not implemented; rely on database disk encryption. |

## Reporting

For this portfolio project, open a private security advisory or contact the
repository owner. Do not include real customer data in reports.

## Deployment checklist

- [ ] Unique `JWT_SECRET` of at least 32 characters.
- [ ] `ENVIRONMENT=production`.
- [ ] Demo seeding disabled unless the deployment is explicitly a demo.
- [ ] Database credentials scoped to the application.
- [ ] HTTPS enforced by the platform.
- [ ] Backups enabled and a restore validated.
- [ ] `LOG_FORMAT=json` and log retention configured.
