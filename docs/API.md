# API reference

Interactive documentation is served by the running backend:

- Swagger UI: `/api/docs`
- ReDoc: `/api/redoc`
- OpenAPI JSON: `/api/openapi.json`

## Conventions

| Concern | Behaviour |
| --- | --- |
| Auth | `Authorization: Bearer <JWT>` on every route except login and probes |
| Content | JSON request/response; CSV for report exports |
| Pagination | `?page=1&page_size=25` → `{ items, total, page, page_size, pages }` |
| Money | JSON numbers in INR; stored as `NUMERIC(12,2)` |
| Errors | `{ "detail": "message", "code": "machine_code", "details": {...} }` |
| Idempotency | `X-Idempotency-Key` on `POST /orders`; replay returns `200` and `X-Idempotent-Replay: true` |
| Request id | Every response carries `X-Request-ID` (accepted from the client or generated) |
| Health | `GET /api/health/live` (process) and `GET /api/health/ready` (database; `503` when down) |

Common status codes: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`
(conflict / invalid transition / insufficient stock), `422` (validation) and
`429` (`rate_limited`, with a `Retry-After` header in seconds) after repeated
failed logins.

## Authentication and users

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | public | `{ email, password }` → token + user |
| GET | `/api/auth/me` | authenticated | Current user and permissions |
| PATCH | `/api/auth/profile` | authenticated | `full_name` |
| POST | `/api/auth/change-password` | authenticated | `current_password`, `new_password` (≥ 8); invalidates existing tokens |
| POST | `/api/auth/logout` | authenticated | Audit-only; JWTs are stateless |
| GET | `/api/roles` | `users:read` | Roles and permission lists |
| GET | `/api/users` | `users:read` | Paginated team |
| POST | `/api/users` | `users:write` | Create a team member |
| PATCH | `/api/users/{id}` | `users:write` | Name, role, active, password reset |
| DELETE | `/api/users/{id}` | `users:write` | Deactivate (soft delete) |

Example:

```cmd
curl.exe -s -X POST http://localhost:8000/api/auth/login ^
  -H "Content-Type: application/json" ^
  -d "{\"email\":\"you@company.com\",\"password\":\"<password>\"}"
```

## Catalogue and inventory

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/api/categories` | `categories:read` |
| POST/PATCH/DELETE | `/api/categories[/{id}]` | `categories:write` |
| GET | `/api/products` | `products:read` |
| GET | `/api/products/{id}` | `products:read` |
| POST/PATCH | `/api/products[/{id}]` | `products:write` |
| POST | `/api/products/{id}/archive`, `/restore` | `products:write` |
| GET | `/api/warehouses` | `warehouses:read` |
| GET | `/api/warehouses/{id}` | `warehouses:read` |
| POST/PATCH | `/api/warehouses[/{id}]` | `warehouses:write` |
| GET | `/api/inventory` | `inventory:read` |
| POST | `/api/inventory/adjust` | `inventory:write` |
| PATCH | `/api/inventory/{id}` | `inventory:write` |
| GET | `/api/movements` | `movements:read` |

Manual adjustment types: `initial_stock`, `stock_receipt`, `damage`,
`correction`, `return`. Damage requires a negative quantity; every adjustment
requires a reason of at least three characters.

```json
{
  "product_id": 12,
  "warehouse_id": 2,
  "movement_type": "stock_receipt",
  "quantity": 25,
  "reason": "Supplier delivery GRN-1042",
  "min_stock_level": 10
}
```

## Customers and sales orders

| Method | Path | Permission |
| --- | --- | --- |
| GET/POST/PATCH | `/api/customers[/{id}]` | `customers:read` / `customers:write` |
| GET | `/api/orders` | `orders:read` |
| GET | `/api/orders/{id}` | `orders:read` |
| GET | `/api/orders/{id}/timeline` | `orders:read` |
| POST | `/api/orders` | `orders:write` |
| POST | `/api/orders/{id}/cancel` | `orders:write` |
| POST | `/api/orders/{id}/status` | `orders:write` |

Create an order (reserves stock atomically):

```cmd
curl.exe -s -X POST http://localhost:8000/api/orders ^
  -H "Authorization: Bearer %TOKEN%" ^
  -H "Content-Type: application/json" ^
  -H "X-Idempotency-Key: checkout-7f3a" ^
  -d "{\"customer_id\":1,\"warehouse_id\":1,\"items\":[{\"product_id\":4,\"quantity\":2}],\"tax_rate\":18,\"shipping_fee\":0,\"notes\":\"Priority dispatch\"}"
```

Order statuses: `pending → confirmed → picking → packed → shipped → delivered`,
with `cancelled` allowed before packing.

## Fulfillment

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/api/fulfillment/queue` | `fulfillment:read` |
| GET | `/api/fulfillment/summary` | `fulfillment:read` |
| GET | `/api/fulfillment/orders/{id}` | `fulfillment:read` |
| POST | `/api/fulfillment/orders/{id}/pick` | `fulfillment:write` |
| POST | `/api/fulfillment/orders/{id}/pack` | `fulfillment:write` |
| POST | `/api/fulfillment/orders/{id}/ship` | `fulfillment:write` |
| POST | `/api/fulfillment/orders/{id}/deliver` | `fulfillment:write` |

Pick payload:

```json
{
  "items": [{ "order_item_id": 31, "picked_quantity": 2 }],
  "complete": true
}
```

`complete: true` packs the order only when every line is fully picked. Ship
payload: `{ "carrier": "BlueDart", "tracking_number": "BD123", "notes": "" }`.

## Stock transfers

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/api/transfers` | `transfers:read` |
| GET | `/api/transfers/{id}` | `transfers:read` |
| POST | `/api/transfers` | `transfers:write` |
| POST | `/api/transfers/{id}/approve` | `transfers:write` |
| POST | `/api/transfers/{id}/dispatch` | `transfers:write` |
| POST | `/api/transfers/{id}/receive` | `transfers:write` |
| POST | `/api/transfers/{id}/cancel` | `transfers:write` |

Cancel requires `{ "reason": "..." }` (≥ 3 characters). Cancel is only valid
while `requested` or `approved`; dispatch requires `approved`; receipt requires
`in_transit`.

## Procurement

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/api/suppliers`, `/api/suppliers/{id}` | `suppliers:read` |
| POST/PATCH | `/api/suppliers[/{id}]` | `suppliers:write` |
| GET | `/api/purchase-orders`, `/{id}` | `purchases:read` |
| POST/PATCH | `/api/purchase-orders[/{id}]` | `purchases:write` |
| POST | `/api/purchase-orders/{id}/submit` | `purchases:write` |
| POST | `/api/purchase-orders/{id}/approve` | `purchases:write` |
| POST | `/api/purchase-orders/{id}/receive` | `purchases:write` |
| POST | `/api/purchase-orders/{id}/cancel` | `purchases:write` |

Receive payload supports partial receipts:

```json
{
  "items": [{ "item_id": 9, "quantity": 4 }],
  "notes": "Two cartons damaged, balance expected Friday"
}
```

## Analytics and system

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/api/dashboard` | `dashboard:read` |
| GET | `/api/reports/inventory-valuation` | `reports:read` |
| GET | `/api/reports/low-stock` | `reports:read` |
| GET | `/api/reports/stock-by-warehouse` | `reports:read` |
| GET | `/api/reports/order-volume` | `reports:read` |
| GET | `/api/reports/best-sellers` | `reports:read` |
| GET | `/api/reports/purchase-history` | `reports:read` |
| GET | `/api/reports/fulfillment-performance` | `reports:read` |
| GET | `/api/reports/warehouse-performance` | `reports:read` |
| GET | `/api/system/public` | public | Name, version and whether demo data is enabled |
| GET | `/api/activity` | `dashboard:read` |
| GET | `/api/system/info` | `dashboard:read` |
| GET | `/api/reports/export/{inventory-valuation,low-stock,best-sellers,purchase-history,movements}.csv` | `reports:read` |

## Permissions

`products:*`, `categories:*`, `warehouses:*`, `inventory:*`, `movements:read`,
`customers:*`, `orders:*`, `fulfillment:*`, `transfers:*`, `suppliers:*`,
`purchases:*`, `reports:read`, `users:*`, `settings:read`, `dashboard:read`.

The `admin` role bypasses permission checks. Other seeded roles:

| Role | Focus |
| --- | --- |
| `inventory_manager` | Catalogue, stock, transfers, reports |
| `warehouse_staff` | Fulfillment, transfers, receiving |
| `order_manager` | Customers, orders, dashboard |
| `procurement_manager` | Suppliers, purchase orders, reports |
