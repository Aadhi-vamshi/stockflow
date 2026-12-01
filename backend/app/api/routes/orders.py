"""Sales order endpoints."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Response, status
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.pagination import paginate
from app.models.customer import Customer
from app.models.order import Order
from app.models.user import User
from app.schemas.common import Page, page_response
from app.schemas.sales import (
    CancelOrderRequest,
    OrderCreate,
    OrderListItem,
    OrderResponse,
    OrderStatusUpdate,
)
from app.services import orders as order_service

router = APIRouter(prefix="/orders", tags=["Orders"])

ReadOrders = Annotated[User, Depends(require_permission("orders:read"))]
WriteOrders = Annotated[User, Depends(require_permission("orders:write"))]


def _to_response(db: DbSession, order: Order) -> OrderResponse:
    schema = OrderResponse.model_validate(order)
    if order.created_by:
        creator = db.get(User, order.created_by)
        if creator:
            schema.created_by_name = creator.full_name
    return schema


@router.get("", response_model=Page[OrderListItem])
def list_orders(
    db: DbSession,
    _: ReadOrders,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    warehouse_id: int | None = None,
    customer_id: int | None = None,
    days: int | None = Query(default=None, ge=1, le=365),
) -> dict:
    stmt = select(Order)
    if status_filter:
        statuses = [item.strip() for item in status_filter.split(",") if item.strip()]
        stmt = stmt.where(Order.status.in_(statuses))
    if warehouse_id:
        stmt = stmt.where(Order.warehouse_id == warehouse_id)
    if customer_id:
        stmt = stmt.where(Order.customer_id == customer_id)
    if days:
        from datetime import timedelta

        stmt = stmt.where(Order.created_at >= datetime.now(UTC) - timedelta(days=days))
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.join(Customer, Customer.id == Order.customer_id)
        stmt = stmt.where(
            or_(
                func.lower(Order.order_number).like(pattern),
                func.lower(Customer.name).like(pattern),
                func.lower(Customer.company).like(pattern),
                func.lower(Customer.email).like(pattern),
            )
        )
    stmt = stmt.order_by(Order.created_at.desc(), Order.id.desc())
    rows, total = paginate(db, stmt, page, page_size)
    items = [
        OrderListItem(
            id=order.id,
            order_number=order.order_number,
            customer=order.customer,
            warehouse=order.warehouse,
            status=order.status,
            total_amount=order.total_amount,
            item_count=len(order.items),
            total_units=sum(item.quantity for item in order.items),
            created_at=order.created_at,
            shipped_at=order.shipped_at,
            delivered_at=order.delivered_at,
        )
        for order in rows
    ]
    return page_response(items, total, page, page_size)


@router.get("/{order_id}", response_model=OrderResponse)
def get_order(order_id: int, db: DbSession, _: ReadOrders) -> OrderResponse:
    order = order_service.get_order(db, order_id)
    return _to_response(db, order)


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreate,
    db: DbSession,
    actor: WriteOrders,
    response: Response,
    idempotency_key: str | None = Header(default=None, alias="X-Idempotency-Key", max_length=120),
) -> OrderResponse:
    order, replayed = order_service.create_order(
        db, user=actor, payload=payload, idempotency_key=idempotency_key
    )
    db.commit()
    db.refresh(order)
    if replayed:
        response.status_code = status.HTTP_200_OK
        response.headers["X-Idempotent-Replay"] = "true"
    return _to_response(db, order)


@router.post("/{order_id}/cancel", response_model=OrderResponse)
def cancel_order(
    order_id: int, payload: CancelOrderRequest, db: DbSession, actor: WriteOrders
) -> OrderResponse:
    order = order_service.cancel_order(db, user=actor, order_id=order_id, reason=payload.reason)
    db.commit()
    db.refresh(order)
    return _to_response(db, order)


@router.post("/{order_id}/status", response_model=OrderResponse)
def update_order_status(
    order_id: int, payload: OrderStatusUpdate, db: DbSession, actor: WriteOrders
) -> OrderResponse:
    order = order_service.transition_status(
        db, user=actor, order_id=order_id, target=payload.status, reason=payload.reason
    )
    db.commit()
    db.refresh(order)
    return _to_response(db, order)


@router.get("/{order_id}/timeline", response_model=list[dict])
def order_timeline(order_id: int, db: DbSession, _: ReadOrders) -> list[dict]:
    from app.models.audit import AuditLog

    order = order_service.get_order(db, order_id)
    entries = db.scalars(
        select(AuditLog)
        .where(AuditLog.entity_type == "order", AuditLog.entity_id == order.id)
        .order_by(AuditLog.created_at.asc())
    ).all()
    return [
        {
            "action": entry.action,
            "user_email": entry.user_email,
            "details": entry.details,
            "created_at": entry.created_at,
        }
        for entry in entries
    ]
