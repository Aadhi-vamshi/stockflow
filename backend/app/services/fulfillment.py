"""Fulfillment: picking, packing, shipping and delivery."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.constants import OrderStatus, ShipmentStatus
from app.core.errors import ConflictError, NotFoundError, ValidationFailure
from app.models.order import Order, Shipment
from app.models.user import User
from app.schemas.sales import PickRequest, ShipRequest
from app.services import inventory as inventory_service
from app.services.audit import record_audit
from app.services.numbering import next_number

CARRIERS = ["Blue Dart", "Delhivery", "DTDC", "Ecom Express", "FedEx", "India Post", "XpressBees"]


def _lock_order(db: Session, order_id: int) -> Order:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise NotFoundError("Order not found")
    return order


def pick_order(db: Session, *, user: User, order_id: int, payload: PickRequest) -> Order:
    order = _lock_order(db, order_id)
    if order.status not in {OrderStatus.CONFIRMED.value, OrderStatus.PICKING.value}:
        raise ConflictError(
            f"Picking requires a confirmed order (current status: {order.status})",
            code="invalid_transition",
        )
    items_by_id = {item.id: item for item in order.items}
    for pick in payload.items:
        item = items_by_id.get(pick.order_item_id)
        if item is None:
            raise ValidationFailure(
                f"Order line {pick.order_item_id} does not belong to this order"
            )
        if pick.picked_quantity > item.quantity:
            raise ValidationFailure(
                f"Cannot pick {pick.picked_quantity} units of {item.product.sku}; "
                f"ordered quantity is {item.quantity}"
            )
        item.picked_quantity = pick.picked_quantity

    if order.status == OrderStatus.CONFIRMED.value:
        order.status = OrderStatus.PICKING.value
        order.packing_started_at = datetime.now(UTC)

    fully_picked = all(item.picked_quantity == item.quantity for item in order.items)
    if payload.complete and not fully_picked:
        raise ValidationFailure("Marking picking complete requires every line to be fully picked")
    if payload.complete and fully_picked:
        order.status = OrderStatus.PACKED.value
        order.packed_at = datetime.now(UTC)

    record_audit(
        db,
        user,
        "order.picked",
        "order",
        order.id,
        {
            "order_number": order.order_number,
            "lines": [
                {"item_id": p.order_item_id, "picked": p.picked_quantity} for p in payload.items
            ],
            "complete": payload.complete,
        },
    )
    db.flush()
    return order


def pack_order(db: Session, *, user: User, order_id: int) -> Order:
    order = _lock_order(db, order_id)
    if order.status != OrderStatus.PICKING.value:
        raise ConflictError(
            "Only orders in picking status can be packed", code="invalid_transition"
        )
    if any(item.picked_quantity != item.quantity for item in order.items):
        raise ConflictError(
            "All order lines must be fully picked before packing", code="incomplete_picking"
        )
    order.status = OrderStatus.PACKED.value
    order.packed_at = datetime.now(UTC)
    record_audit(
        db,
        user,
        "order.packed",
        "order",
        order.id,
        {"order_number": order.order_number},
    )
    db.flush()
    return order


def ship_order(db: Session, *, user: User, order_id: int, payload: ShipRequest) -> Order:
    order = _lock_order(db, order_id)
    if order.status != OrderStatus.PACKED.value:
        raise ConflictError("Only packed orders can be shipped", code="invalid_transition")
    if order.shipment is not None:
        raise ConflictError("This order already has a shipment", code="duplicate_shipment")

    shipment_number = next_number(db, "shipment", "SHP")
    inventory_service.deduct_shipped_stock(
        db,
        user=user,
        warehouse_id=order.warehouse_id,
        items=[(item.product_id, item.quantity) for item in order.items],
        reference_id=order.id,
        reference_number=order.order_number,
        reason=f"Order {order.order_number} shipped via {payload.carrier}",
    )

    now = datetime.now(UTC)
    shipment = Shipment(
        shipment_number=shipment_number,
        order_id=order.id,
        carrier=payload.carrier,
        tracking_number=payload.tracking_number,
        status=ShipmentStatus.IN_TRANSIT.value,
        notes=payload.notes,
        shipped_at=now,
        created_by=user.id,
    )
    db.add(shipment)
    order.shipment = shipment
    order.status = OrderStatus.SHIPPED.value
    order.shipped_at = now
    record_audit(
        db,
        user,
        "order.shipped",
        "order",
        order.id,
        {
            "order_number": order.order_number,
            "shipment_number": shipment_number,
            "carrier": payload.carrier,
        },
    )
    db.flush()
    return order


def deliver_order(db: Session, *, user: User, order_id: int) -> Order:
    order = _lock_order(db, order_id)
    if order.status != OrderStatus.SHIPPED.value:
        raise ConflictError(
            "Only shipped orders can be marked delivered", code="invalid_transition"
        )
    now = datetime.now(UTC)
    order.status = OrderStatus.DELIVERED.value
    order.delivered_at = now
    if order.shipment is not None:
        order.shipment.status = ShipmentStatus.DELIVERED.value
        order.shipment.delivered_at = now
    record_audit(
        db,
        user,
        "order.delivered",
        "order",
        order.id,
        {"order_number": order.order_number},
    )
    db.flush()
    return order
