# Database

PostgreSQL 16 is the only stateful dependency. SQLAlchemy 2 models are the
source of truth and Alembic owns schema history.

## Entity relationship diagram

```mermaid
erDiagram
    ROLES ||--o{ USERS : grants
    CATEGORIES ||--o{ PRODUCTS : groups
    PRODUCTS ||--o{ INVENTORY : stocked_as
    WAREHOUSES ||--o{ INVENTORY : holds
    PRODUCTS ||--o{ INVENTORY_MOVEMENTS : moves
    WAREHOUSES ||--o{ INVENTORY_MOVEMENTS : records
    CUSTOMERS ||--o{ ORDERS : places
    WAREHOUSES ||--o{ ORDERS : fulfills
    ORDERS ||--|{ ORDER_ITEMS : contains
    ORDERS ||--o| SHIPMENTS : ships
    PRODUCTS ||--o{ ORDER_ITEMS : sold_as
    SUPPLIERS ||--o{ PURCHASE_ORDERS : supplies
    WAREHOUSES ||--o{ PURCHASE_ORDERS : receives
    PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_ITEMS : contains
    PRODUCTS ||--o{ PURCHASE_ORDER_ITEMS : ordered_as
    WAREHOUSES ||--o{ STOCK_TRANSFERS : source
    WAREHOUSES ||--o{ STOCK_TRANSFERS : destination
    STOCK_TRANSFERS ||--|{ STOCK_TRANSFER_ITEMS : contains
    PRODUCTS ||--o{ STOCK_TRANSFER_ITEMS : moved_as
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o{ IDEMPOTENCY_KEYS : owns
```

## Tables

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `roles` | Role name, description, JSON permission list | `name` unique |
| `users` | Argon2 password hash, role, active flag, token version | `email` unique; `token_version` invalidates old JWTs |
| `categories` | Product grouping | `name` unique |
| `products` | SKU, pricing, unit, archive flag | `sku` unique |
| `warehouses` | Code, city, active flag | `code` unique |
| `inventory` | Per product/warehouse stock | `(product_id, warehouse_id)` unique; on-hand, reserved and `reserved <= on_hand` checks |
| `inventory_movements` | Append-only stock ledger | Indexes on `(product_id, created_at)` and `(warehouse_id, created_at)` |
| `customers` | Billing/contact records | `code` unique |
| `orders` | Sales order header, totals, status | `order_number` unique; non-negative total checks |
| `order_items` | Line quantities, picked quantity, pricing | `(order_id, product_id)` unique; `quantity > 0`; `0 <= picked_quantity <= quantity` |
| `shipments` | Carrier, tracking, delivered timestamp | one shipment per order |
| `suppliers` | Procurement partners | `code` unique |
| `purchase_orders` | PO header and status | `po_number` unique; non-negative totals |
| `purchase_order_items` | Ordered/received quantities and unit cost | `(purchase_order_id, product_id)` unique; received bounds |
| `stock_transfers` | Source/destination and lifecycle | source ≠ destination check; `transfer_number` unique |
| `stock_transfer_items` | Transfer quantities | `(transfer_id, product_id)` unique; `quantity > 0` |
| `audit_logs` | Actor, action, entity, JSON diff | indexed by action, entity, created_at |
| `idempotency_keys` | Request replay protection | `(user_id, endpoint, key)` unique |
| `login_rate_limits` | Hashed login attempt buckets and temporary blocks | `key_hash` primary key; index on `updated_at`; 24-hour retention |

`login_rate_limits` stores only HMAC-SHA256 bucket keys derived from the email,
client IP and `JWT_SECRET`; raw emails and IP addresses are never persisted.

Money is stored as `NUMERIC(12, 2)` and serialised as a float by the API `Money`
type. Quantities are integers; the domain does not support fractional units.

## Reservation semantics

`quantity_available` is **derived**, never stored:

```sql
quantity_available = quantity_on_hand - quantity_reserved
```

| Event | On hand | Reserved |
| --- | --- | --- |
| Order created | — | `+qty` |
| Order cancelled | — | `-qty` |
| Order shipped | `-qty` | `-qty` |
| Transfer approved | — | `+qty` at source |
| Transfer dispatched | `-qty` at source | `-qty` at source |
| Transfer received | `+qty` at destination | — |
| PO receipt | `+qty` | — |
| Manual receipt/damage | `±qty` | — |

The check constraint `quantity_reserved <= quantity_on_hand` makes an
inconsistent reservation impossible even under a bug in application code.

## Concurrency

Stock mutations use pessimistic row locks:

```sql
SELECT ... FROM inventory
WHERE warehouse_id = :warehouse AND product_id IN (...)
ORDER BY product_id
FOR UPDATE;
```

Ordering the locks deterministically prevents deadlocks between concurrent
orders that touch the same products in different cart order. The lock, the
availability check and the mutation happen in one transaction; a failed check
rolls back the whole request.

## Numbering

`app/services/numbering.py` uses native PostgreSQL sequences:

| Document | Sequence | Format |
| --- | --- | --- |
| Sales order | `stockflow_sales_order_seq` | `SO-00001` |
| Purchase order | `stockflow_purchase_order_seq` | `PO-00001` |
| Stock transfer | `stockflow_stock_transfer_seq` | `TR-00001` |
| Shipment | `stockflow_shipment_seq` | `SHP-00001` |
| Customer | `stockflow_customer_seq` | `CUS-00001` |
| Supplier | `stockflow_supplier_seq` | `SUP-00001` |

Sequences are non-transactional, so cancelled transactions can leave gaps. That
is acceptable for business documents and avoids a hot counter row.

## Migrations

```cmd
cd backend
.venv\Scripts\python.exe -m alembic upgrade head
.venv\Scripts\python.exe -m alembic current
.venv\Scripts\python.exe -m alembic revision --autogenerate -m "describe change"
```

Rules:

- Never edit an applied migration; add a new one.
- Review autogenerated migrations for destructive operations before deploying.
- Back up before a migration that drops or rewrites data.
- Production migrations run automatically in the backend container start command;
  they are still reviewed in CI and in the release checklist.

## Backup and restore

Use `pg_dump` custom format and verify restores on an isolated database, never
over the source database.

```cmd
docker exec stockflow-db pg_dump -U stockflow -Fc -d stockflow -f /tmp/stockflow.dump
docker cp stockflow-db:/tmp/stockflow.dump .\stockflow.dump

docker exec stockflow-db createdb -U stockflow stockflow_restore_check
docker cp .\stockflow.dump stockflow-db:/tmp/restore.dump
docker exec stockflow-db pg_restore -U stockflow -d stockflow_restore_check --clean --if-exists /tmp/restore.dump
docker exec stockflow-db psql -U stockflow -d stockflow_restore_check -c "select count(*) from orders;"
```

Record the row counts and restore duration. Drop the verification database only
after the check is signed off.

`pg_restore --clean` without `--if-exists` prints one `error:` line for every
object it tries to drop from the empty target database, followed by a summary
warning. Those messages are expected and do not indicate a corrupt dump. Always
use `--clean --if-exists` so a clean restore reports zero errors.

Neon provides point-in-time restore and database branches; see
[docs/OPERATIONS.md](OPERATIONS.md) for the validation procedure.
