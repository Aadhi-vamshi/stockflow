"""Sales order lifecycle and transactional reservation."""

from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.constants import CANCELLABLE_ORDER_STATUSES, ORDER_TRANSITIONS, OrderStatus
from app.core.errors import ConflictError, NotFoundError, ValidationFailure
from app.models.audit import IdempotencyKey
from app.models.customer import Customer
from app.models.order import Order, OrderItem
from app.models.product import Product
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.sales import OrderCreate
from app.services import inventory as inventory_service
from app.services.audit import record_audit
from app.services.numbering import next_number

CENT = Decimal("0.01")
IDEMPOTENCY_ENDPOINT = "POST /api/orders"


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _find_idempotent_order(db: Session, user_id: int, key: str) -> Order | None:
    record = db.scalar(
        select(IdempotencyKey).where(
            IdempotencyKey.user_id == user_id,
            IdempotencyKey.endpoint == IDEMPOTENCY_ENDPOINT,
            IdempotencyKey.key == key,
        )
    )
    if record and record.resource_type == "order" and record.resource_id:
        return db.get(Order, record.resource_id)
    return None


def create_order(
    db: Session, *, user: User, payload: OrderCreate, idempotency_key: str | None = None
) -> tuple[Order, bool]:
    """Create an order and reserve stock atomically.

    Returns (order, replayed). ``replayed`` is True when an idempotency key
    matched a previously created order, so no new stock was reserved.
    """
    key_record: IdempotencyKey | None = None
    if idempotency_key:
        existing = _find_idempotent_order(db, user.id, idempotency_key)
        if existing is not None:
            return existing, True
        key_record = IdempotencyKey(
            user_id=user.id,
            endpoint=IDEMPOTENCY_ENDPOINT,
            key=idempotency_key,
            resource_type="order",
            resource_id=0,
        )
        db.add(key_record)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            existing = _find_idempotent_order(db, user.id, idempotency_key)
            if existing is not None:
                return existing, True
            raise ConflictError("Duplicate request detected. Please retry.") from None

    customer = db.get(Customer, payload.customer_id)
    if customer is None:
        raise NotFoundError("Customer not found")
    if not customer.is_active:
        raise ConflictError("Cannot create an order for an inactive customer")
    warehouse = db.get(Warehouse, payload.warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")
    if not warehouse.is_active:
        raise ConflictError("Cannot fulfill orders from an inactive warehouse")

    product_ids = [item.product_id for item in payload.items]
    products = {
        product.id: product
        for product in db.scalars(select(Product).where(Product.id.in_(product_ids))).all()
    }
    missing = [pid for pid in product_ids if pid not in products]
    if missing:
        raise NotFoundError(f"Product(s) not found: {', '.join(map(str, missing))}")
    for product in products.values():
        if product.is_archived:
            raise ConflictError(f"{product.sku} is archived and cannot be ordered")

    order_number = next_number(db, "sales_order", "SO")

    subtotal = Decimal("0")
    order_items: list[OrderItem] = []
    for item in payload.items:
        product = products[item.product_id]
        line_total = _money(Decimal(product.selling_price) * item.quantity)
        subtotal += line_total
        order_items.append(
            OrderItem(
                product_id=product.id,
                quantity=item.quantity,
                unit_price=product.selling_price,
                line_total=line_total,
            )
        )

    subtotal = _money(subtotal)
    tax_amount = _money(subtotal * Decimal(payload.tax_rate) / Decimal("100"))
    total_amount = _money(subtotal + tax_amount + Decimal(payload.shipping_fee))

    order = Order(
        order_number=order_number,
        customer_id=customer.id,
        warehouse_id=warehouse.id,
        status=OrderStatus.PENDING.value,
        subtotal=subtotal,
        tax_rate=payload.tax_rate,
        tax_amount=tax_amount,
        shipping_fee=payload.shipping_fee,
        total_amount=total_amount,
        notes=payload.notes,
        created_by=user.id,
        items=order_items,
    )
    db.add(order)
    db.flush()

    # Locks + availability validation happen inside the transaction. Any failure
    # raises and rolls back the order, items, ledger and sequence consumption.
    inventory_service.reserve_stock(
        db,
        user=user,
        warehouse_id=warehouse.id,
        items=[(item.product_id, item.quantity) for item in payload.items],
        reference_type="order",
        reference_id=order.id,
        reference_number=order_number,
        reason=f"Reserved for order {order_number}",
    )

    # Point the idempotency record at the new order.
    if key_record is not None:
        key_record.resource_id = order.id

    record_audit(
        db,
        user,
        "order.created",
        "order",
        order.id,
        {
            "order_number": order.order_number,
            "total_amount": str(order.total_amount),
            "items": len(order.items),
        },
    )
    db.flush()
    return order, False


def get_order(db: Session, order_id: int) -> Order:
    order = db.get(Order, order_id)
    if order is None:
        raise NotFoundError("Order not found")
    return order


def _lock_order(db: Session, order_id: int) -> Order:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise NotFoundError("Order not found")
    return order


def transition_status(
    db: Session, *, user: User, order_id: int, target: str, reason: str | None = None
) -> Order:
    order = _lock_order(db, order_id)
    try:
        current = OrderStatus(order.status)
        target_status = OrderStatus(target)
    except ValueError as exc:
        raise ValidationFailure(f"Unknown order status: {target}") from exc

    if target_status == OrderStatus.SHIPPED:
        raise ValidationFailure("Use the shipment endpoint to ship an order")
    if target_status == OrderStatus.CANCELLED:
        raise ValidationFailure("Use the cancel endpoint to cancel an order")
    if target_status not in ORDER_TRANSITIONS[current]:
        raise ConflictError(
            f"Cannot move order from {current.value} to {target_status.value}",
            code="invalid_transition",
        )
    if target_status == OrderStatus.PACKED:
        incomplete = [i for i in order.items if i.picked_quantity != i.quantity]
        if incomplete:
            raise ConflictError(
                "All order lines must be fully picked before packing",
                code="incomplete_picking",
            )

    now = datetime.now(UTC)
    order.status = target_status.value
    if target_status == OrderStatus.CONFIRMED:
        order.confirmed_at = now
    elif target_status == OrderStatus.PICKING:
        order.packing_started_at = now
    elif target_status == OrderStatus.PACKED:
        order.packed_at = now
    elif target_status == OrderStatus.DELIVERED:
        order.delivered_at = now
        if order.shipment is not None:
            order.shipment.status = "delivered"
            order.shipment.delivered_at = now

    record_audit(
        db,
        user,
        f"order.{target_status.value}",
        "order",
        order.id,
        {"order_number": order.order_number, "reason": reason},
    )
    db.flush()
    return order


def cancel_order(db: Session, *, user: User, order_id: int, reason: str) -> Order:
    order = _lock_order(db, order_id)
    if order.status not in {status.value for status in CANCELLABLE_ORDER_STATUSES}:
        raise ConflictError(
            f"Orders in {order.status} status cannot be cancelled",
            code="invalid_transition",
        )
    items = [(item.product_id, item.quantity) for item in order.items]
    inventory_service.release_reservations(
        db,
        user=user,
        warehouse_id=order.warehouse_id,
        items=items,
        reference_type="order",
        reference_id=order.id,
        reference_number=order.order_number,
        reason=f"Order {order.order_number} cancelled: {reason}",
    )
    order.status = OrderStatus.CANCELLED.value
    order.cancelled_at = datetime.now(UTC)
    order.cancel_reason = reason
    record_audit(
        db,
        user,
        "order.cancelled",
        "order",
        order.id,
        {"order_number": order.order_number, "reason": reason},
    )
    db.flush()
    return order
