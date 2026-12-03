# Operations runbook

## Service map

| Component | Local | Railway | Health |
| --- | --- | --- | --- |
| Frontend (nginx) | `http://localhost:8090` | public domain | `GET /` |
| Backend (FastAPI) | `http://localhost:8000` | private + optional public domain | `GET /api/health/ready` |
| PostgreSQL 16 | `localhost:55432` | managed plugin | backend readiness probe |

## Health and readiness

- `GET /api/health/live` — process is up. Never touches the database.
- `GET /api/health/ready` — executes `SELECT 1`. Returns `200` with
  `database: "up"`, or `503` with `database: "down"`.
- `GET /api/health` — backwards-compatible alias for readiness.

Point platform health checks at **readiness**. A process that cannot reach
PostgreSQL should be restarted or removed from the pool.

## Logs

Set `LOG_FORMAT=json` in production. Every request emits one line with
`request_id`, `method`, `path`, `status` and `duration_ms`; the same id is
returned in the `X-Request-ID` response header. Correlate a user report with the
header value rather than guessing from timestamps.

Example:

```json
{"timestamp":"2026-12-02T08:15:04.812Z","level":"info","logger":"stockflow","message":"GET /api/orders -> 200","request_id":"8f3c1a2b9d4e","method":"GET","path":"/api/orders","status":200,"duration_ms":42.7}
```

## Routine checks

Run after every deployment:

```cmd
curl.exe -s http://<backend>/api/health/ready
curl.exe -s -o NUL -w "%%{http_code}" http://<frontend>/
```

Then sign in, open the dashboard, and confirm the seeded counts match the
environment you expect.

## Backup and restore validation

Never restore over the live database. Use an isolated database and verify row
counts before declaring success.

```cmd
docker exec stockflow-db pg_dump -U stockflow -Fc -d stockflow -f /tmp/stockflow.dump
docker cp stockflow-db:/tmp/stockflow.dump .\stockflow.dump

docker exec stockflow-db createdb -U stockflow stockflow_restore_check
docker cp .\stockflow.dump stockflow-db:/tmp/restore.dump
docker exec stockflow-db pg_restore -U stockflow -d stockflow_restore_check --clean --if-exists /tmp/restore.dump

docker exec stockflow-db psql -U stockflow -d stockflow_restore_check -c "select count(*) from orders"
docker exec stockflow-db psql -U stockflow -d stockflow_restore_check -c "select count(*) from inventory_movements"
```

Acceptance: counts match the source, `alembic_version` equals the deployed
revision, and a smoke login succeeds against the restored database. Record the
dump size, restore duration and verification date.

On Railway, use the PostgreSQL service's backup/snapshot feature and restore to
a temporary service before promoting it.

## Data integrity checks

```sql
-- Reserved stock can never exceed on-hand (constraint should make this empty)
SELECT * FROM inventory WHERE quantity_reserved > quantity_on_hand;

-- Inventory rows without a matching product or warehouse
SELECT i.id FROM inventory i
LEFT JOIN products p ON p.id = i.product_id
LEFT JOIN warehouses w ON w.id = i.warehouse_id
WHERE p.id IS NULL OR w.id IS NULL;

-- Orders whose line totals disagree with the header
SELECT o.id, o.total_amount, SUM(oi.line_total) AS lines
FROM orders o JOIN order_items oi ON oi.order_id = o.id
GROUP BY o.id, o.total_amount
HAVING o.total_amount <> SUM(oi.line_total);
```

The ledger is append-only. If stock looks wrong, reconcile from
`inventory_movements` rather than editing rows by hand.

## Incident playbook

### Backend returns 503 on readiness

1. Confirm the database service is running and reachable.
2. Check the backend logs for `Database health check failed` and the underlying
   psycopg error.
3. Verify `DATABASE_URL` and credentials in the platform variables.
4. Restart the backend only after the database is healthy; migrations run on boot.

### Deployment fails during migration

1. Read the Alembic error; do not rerun blindly.
2. Restore the previous application revision so the API and schema stay aligned.
3. Fix the migration locally, test it against a copy, then redeploy.

### Elevated 5xx or latency

1. Check readiness and the access log `duration_ms` distribution.
2. Look for lock waits: `SELECT * FROM pg_stat_activity WHERE wait_event_type = 'Lock';`
3. Long-running transactions usually mean an order or transfer is holding
   inventory locks. Identify the query and the request id.
4. Scale vertically first; this workload is database-bound, not CPU-bound.

### Suspected stock inconsistency

1. Capture the affected `inventory` row and its movements.
2. Reproduce the workflow on the E2E database.
3. Fix the service defect and add a regression test before adjusting production
   data. Any manual correction must be recorded as a `correction` movement with a
   reason and an audit entry.

### Suspected credential compromise

1. Rotate `JWT_SECRET` (invalidates all sessions).
2. Deactivate the account (`DELETE /api/users/{id}`).
3. Review `audit_logs` for the actor and time window.
4. Rotate the database password and redeploy.

## Rollback

Railway keeps previous deployments. Roll back the application first; only roll
back a migration when the previous release cannot read the new schema, and only
with a verified backup. Never use `alembic downgrade` on production without a
tested restore path.

## Maintenance window

1. Announce the window.
2. Take a verified backup.
3. Deploy during low traffic.
4. Run readiness, smoke login, order creation and fulfillment checks.
5. Monitor error rate and lock waits for 30 minutes.

## Capacity notes

The app is a single stateless backend container plus PostgreSQL. Scale the
backend horizontally if needed; sessions are stateless JWTs. Database connection
pooling is the first limit to review. Redis, Celery and Kubernetes are
intentionally not part of this deployment.
