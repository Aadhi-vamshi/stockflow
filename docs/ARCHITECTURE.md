# Architecture

StockFlow is a **modular monolith**: one FastAPI deployment, one PostgreSQL
database, and one static React frontend. Modules are separated by folder and
service boundaries rather than by network calls, which keeps stock mutations
transactional and the operational surface small.

## System context

```mermaid
flowchart LR
    U[Operations user] -->|HTTPS| N[nginx / static SPA]
    N -->|/api same-origin| A[FastAPI app]
    A -->|SQLAlchemy + psycopg| P[(PostgreSQL 16)]
    A -->|structured logs| L[Platform log stream]
    A -->|OpenAPI| D[/api/docs]
```

The browser never talks to PostgreSQL. In the Docker Compose topology nginx
proxies `/api` on the same origin, so CORS is not involved. In the Render
deployment the frontend is built with `VITE_API_URL` pointing at the API origin,
so the backend's `CORS_ORIGINS` must contain the exact frontend origin.

## Backend layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| HTTP | `app/api/routes` | Routing, auth dependencies, pagination, response models |
| Contracts | `app/schemas` | Pydantic request/response validation and money serialisation |
| Domain services | `app/services` | Transactions, locking, state machines, ledger writes |
| Persistence | `app/models`, `app/db` | SQLAlchemy 2 models, session factory, constraints |
| Platform | `app/core` | Settings, JWT/passwords, permissions, typed errors, logging |
| Jobs | `app/seed.py` | Explicit, guarded demo seeding |

Routes contain no business rules. Domain services receive plain values and stay
directly testable; the login rate-limit service is the one deliberate exception
because it resolves the client address from the ASGI request.

## Key invariants

1. **Stock is never negative.** Database checks enforce `quantity_on_hand >= 0`,
   `quantity_reserved >= 0`, and `quantity_reserved <= quantity_on_hand`.
2. **Every stock change is a ledger entry.** `inventory_movements` is append-only;
   adjustments, sales, receipts and transfers all reference a movement.
3. **Reservations are transactional.** Order creation and transfer approval lock
   the affected inventory rows with `SELECT ... FOR UPDATE` in deterministic
   product order, validate availability, then mutate.
4. **State machines are server-side.** Orders, purchase orders and transfers
   reject invalid transitions with `409 Conflict` even if the UI is bypassed.
5. **Creation is idempotent.** Order creation stores `(user, endpoint, key)` and
   replays the original order on retry, returning `200` plus
   `X-Idempotent-Replay: true`.
6. **Human-readable numbers come from sequences.** PostgreSQL sequences
   (`stockflow_*_seq`) generate `SO-00001`, `PO-00001`, `TR-00001` without a
   locked counter table.

## Order-to-cash flow

```mermaid
sequenceDiagram
    participant UI
    participant API
    participant DB
    UI->>API: POST /api/orders (X-Idempotency-Key)
    API->>DB: insert idempotency row (unique user+endpoint+key)
    API->>DB: SELECT inventory FOR UPDATE (ordered by product)
    API->>DB: validate available >= requested
    API->>DB: reserved += requested
    API->>DB: insert order + items + audit
    API-->>UI: 201 order (pending)
    UI->>API: POST /orders/{id}/status confirmed
    UI->>API: POST /fulfillment/orders/{id}/pick
    UI->>API: POST /fulfillment/orders/{id}/pack
    UI->>API: POST /fulfillment/orders/{id}/ship
    API->>DB: on_hand -= units, reserved -= units, movement
    UI->>API: POST /fulfillment/orders/{id}/deliver
```

Picking records per-line quantities; packing requires every line to be fully
picked; shipping creates a single shipment and deducts stock exactly once;
delivery closes the order.

## Transfer flow

```mermaid
stateDiagram-v2
    [*] --> requested
    requested --> approved: reserve source stock
    requested --> cancelled: release nothing
    approved --> in_transit: deduct source on-hand
    approved --> cancelled: release reservation
    in_transit --> received: add destination on-hand
```

In-transit stock is deliberately **not** counted at either warehouse: dispatch
removes it from the source, receipt adds it to the destination.

## Purchasing flow

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_approval: submit
    pending_approval --> approved: approve
    approved --> partially_received: receive some lines
    partially_received --> received: receive the rest
    approved --> received: receive all
    draft --> cancelled
    pending_approval --> cancelled
    approved --> cancelled
```

Receiving writes stock and a movement per line and supports partial receipts.

## Frontend architecture

- **React 19 + TypeScript + Vite** single-page application.
- **TanStack Router** for typed, file-free route definitions and auth guards.
- **TanStack Query** for server state, cache invalidation and background refresh.
- **Tailwind CSS 3.4** design system in `src/components/ui`.
- **Recharts** for operational charts; all values are computed by the API.
- Feature pages live in `src/pages`, API hooks in `src/lib/queries.ts`, and the
  typed contract in `src/types.ts`.

The API base URL is `/api` by default. `VITE_API_URL` can point at a different
origin for split deployments.

## Deployment topology

```mermaid
flowchart TB
    subgraph Render
      F[Frontend service<br/>static build + VITE_API_URL]
      B[Backend service<br/>uvicorn + alembic on boot]
    end
    subgraph Neon
      DB[(PostgreSQL 16)]
    end
    Browser -->|HTTPS| F
    Browser -->|HTTPS /api| B
    B -->|TLS| DB
```

- **Frontend**: Render static site built from `frontend`, calling the API origin
  configured through `VITE_API_URL`.
- **Backend**: Render Docker service from `backend`; `alembic upgrade head` runs
  before uvicorn.
- **Database**: Neon PostgreSQL; only the backend connects to it with the private
  `DATABASE_URL`.
- **Local Docker Compose** remains the same-origin topology: nginx serves the SPA
  and proxies `/api` to the backend.

## Trade-offs

- A modular monolith avoids distributed transactions and is the right size for
  this domain. Heavy analytics would move to a read replica or warehouse.
- Synchronous request/response keeps stock operations easy to reason about. Email
  or carrier webhooks would need a queue and are intentionally out of scope.
- Sequence-based numbering is gap-tolerant; business documents do not require
  gapless numbering.
