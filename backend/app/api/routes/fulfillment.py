"""Fulfillment queue, picking, packing, shipment and delivery."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select

from app.core.constants import OrderStatus
from app.core.deps import DbSession, require_permission
from app.models.order import Order, Shipment
from app.models.user import User
from app.schemas.common import Page, page_response
from app.schemas.sales import (
    DeliverRequest,
    OrderListItem,
    OrderResponse,
    PickRequest,
    ShipRequest,
)
from app.services import fulfillment
from app.services import orders as order_service

router = APIRouter(prefix="/fulfillment", tags=["Fulfillment"])

ReadFulfillment = Annotated[User, Depends(require_permission("fulfillment:read"))]
WriteFulfillment = Annotated[User, Depends(require_permission("fulfillment:write"))]


def _to_response(db: DbSession, order: Order) -> OrderResponse:
    schema = OrderResponse.model_validate(order)
    if order.created_by:
        creator = db.get(User, order.created_by)
        if creator:
            schema.created_by_name = creator.full_name
    return schema


def _list_item(order: Order) -> OrderListItem:
    return OrderListItem(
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


@router.get("/queue", response_model=Page[OrderListItem])
def fulfillment_queue(
    db: DbSession,
    _: ReadFulfillment,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    stage: str = Query("active", pattern="^(active|ready|picking|packed|shipped|delivered)$"),
    warehouse_id: int | None = None,
    q: str | None = None,
) -> dict:
    stmt = select(Order)
    statuses = {
        "active": [
            OrderStatus.CONFIRMED.value,
            OrderStatus.PICKING.value,
            OrderStatus.PACKED.value,
        ],
        "ready": [OrderStatus.CONFIRMED.value],
        "picking": [OrderStatus.PICKING.value],
        "packed": [OrderStatus.PACKED.value],
        "shipped": [OrderStatus.SHIPPED.value],
        "delivered": [OrderStatus.DELIVERED.value],
    }[stage]
    stmt = stmt.where(Order.status.in_(statuses))
    if warehouse_id:
        stmt = stmt.where(Order.warehouse_id == warehouse_id)
    if q:
        from app.models.customer import Customer

        pattern = f"%{q.lower()}%"
        stmt = stmt.join(Customer, Customer.id == Order.customer_id).where(
            func.lower(Customer.name).like(pattern) | func.lower(Order.order_number).like(pattern)
        )
    stmt = stmt.order_by(Order.created_at.asc())
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return page_response([_list_item(order) for order in rows], total, page, page_size)


@router.get("/summary", response_model=dict)
def fulfillment_summary(db: DbSession, _: ReadFulfillment) -> dict:
    counts = dict(
        db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all()
    )
    shipments = dict(
        db.execute(select(Shipment.status, func.count(Shipment.id)).group_by(Shipment.status)).all()
    )
    return {
        "ready_to_pick": counts.get(OrderStatus.CONFIRMED.value, 0),
        "picking": counts.get(OrderStatus.PICKING.value, 0),
        "packed": counts.get(OrderStatus.PACKED.value, 0),
        "shipped": counts.get(OrderStatus.SHIPPED.value, 0),
        "delivered": counts.get(OrderStatus.DELIVERED.value, 0),
        "shipments_in_transit": shipments.get("in_transit", 0),
        "carriers": fulfillment.CARRIERS,
    }


@router.post("/orders/{order_id}/pick", response_model=OrderResponse)
def pick_order(
    order_id: int, payload: PickRequest, db: DbSession, actor: WriteFulfillment
) -> OrderResponse:
    order = fulfillment.pick_order(db, user=actor, order_id=order_id, payload=payload)
    db.commit()
    db.refresh(order)
    return _to_response(db, order)


@router.post("/orders/{order_id}/pack", response_model=OrderResponse)
def pack_order(order_id: int, db: DbSession, actor: WriteFulfillment) -> OrderResponse:
    order = fulfillment.pack_order(db, user=actor, order_id=order_id)
    db.commit()
    db.refresh(order)
    return _to_response(db, order)


@router.post("/orders/{order_id}/ship", response_model=OrderResponse)
def ship_order(
    order_id: int, payload: ShipRequest, db: DbSession, actor: WriteFulfillment
) -> OrderResponse:
    order = fulfillment.ship_order(db, user=actor, order_id=order_id, payload=payload)
    db.commit()
    db.refresh(order)
    return _to_response(db, order)


@router.post("/orders/{order_id}/deliver", response_model=OrderResponse)
def deliver_order(
    order_id: int, payload: DeliverRequest, db: DbSession, actor: WriteFulfillment
) -> OrderResponse:
    order = fulfillment.deliver_order(db, user=actor, order_id=order_id)
    db.commit()
    db.refresh(order)
    return _to_response(db, order)


@router.get("/orders/{order_id}", response_model=OrderResponse)
def fulfillment_order(order_id: int, db: DbSession, _: ReadFulfillment) -> OrderResponse:
    order = order_service.get_order(db, order_id)
    return _to_response(db, order)
