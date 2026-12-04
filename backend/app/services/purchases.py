"""Procurement: purchase orders and receiving."""

from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.constants import PurchaseOrderStatus
from app.core.errors import ConflictError, NotFoundError, ValidationFailure
from app.models.product import Product
from app.models.supplier import PurchaseOrder, PurchaseOrderItem, Supplier
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.procurement import (
    PurchaseOrderCreate,
    PurchaseOrderUpdate,
    ReceiveRequest,
)
from app.services import inventory as inventory_service
from app.services.audit import record_audit
from app.services.numbering import next_number

CENT = Decimal("0.01")


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _lock_po(db: Session, po_id: int) -> PurchaseOrder:
    po = db.scalar(select(PurchaseOrder).where(PurchaseOrder.id == po_id).with_for_update())
    if po is None:
        raise NotFoundError("Purchase order not found")
    return po


def _totals(
    items: list["PricedLine"], tax_rate: Decimal, shipping_fee: Decimal
) -> tuple[Decimal, Decimal, Decimal]:
    subtotal = _money(
        sum((Decimal(item.unit_cost) * item.quantity_ordered for item in items), Decimal("0"))
    )
    tax_amount = _money(subtotal * Decimal(tax_rate) / Decimal("100"))
    return subtotal, tax_amount, _money(subtotal + tax_amount + Decimal(shipping_fee))


class PricedLine(Protocol):
    unit_cost: Decimal
    quantity_ordered: int


def _validate_products(db: Session, product_ids: list[int]) -> dict[int, Product]:
    products = {
        product.id: product
        for product in db.scalars(select(Product).where(Product.id.in_(product_ids))).all()
    }
    missing = [pid for pid in product_ids if pid not in products]
    if missing:
        raise NotFoundError(f"Product(s) not found: {', '.join(map(str, missing))}")
    for product in products.values():
        if product.is_archived:
            raise ConflictError(f"{product.sku} is archived and cannot be purchased")
    return products


def _validate_supplier_warehouse(
    db: Session, supplier_id: int, warehouse_id: int
) -> tuple[Supplier, Warehouse]:
    supplier = db.get(Supplier, supplier_id)
    if supplier is None:
        raise NotFoundError("Supplier not found")
    if not supplier.is_active:
        raise ConflictError("Cannot raise a purchase order for an inactive supplier")
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")
    if not warehouse.is_active:
        raise ConflictError("Cannot receive stock into an inactive warehouse")
    return supplier, warehouse


def create_purchase_order(
    db: Session, *, user: User, payload: PurchaseOrderCreate
) -> PurchaseOrder:
    _validate_supplier_warehouse(db, payload.supplier_id, payload.warehouse_id)
    _validate_products(db, [item.product_id for item in payload.items])

    subtotal, tax_amount, total_amount = _totals(
        payload.items, payload.tax_rate, payload.shipping_fee
    )
    po = PurchaseOrder(
        po_number=next_number(db, "purchase_order", "PO"),
        supplier_id=payload.supplier_id,
        warehouse_id=payload.warehouse_id,
        status=PurchaseOrderStatus.DRAFT.value,
        order_date=payload.order_date or date.today(),
        expected_date=payload.expected_date,
        subtotal=subtotal,
        tax_amount=tax_amount,
        shipping_fee=payload.shipping_fee,
        total_amount=total_amount,
        notes=payload.notes,
        created_by=user.id,
        items=[
            PurchaseOrderItem(
                product_id=item.product_id,
                quantity_ordered=item.quantity_ordered,
                unit_cost=item.unit_cost,
                line_total=_money(Decimal(item.unit_cost) * item.quantity_ordered),
            )
            for item in payload.items
        ],
    )
    db.add(po)
    db.flush()
    record_audit(
        db, user, "purchase_order.created", "purchase_order", po.id, {"po_number": po.po_number}
    )
    db.flush()
    return po


def update_purchase_order(
    db: Session, *, user: User, po_id: int, payload: PurchaseOrderUpdate
) -> PurchaseOrder:
    po = _lock_po(db, po_id)
    if po.status != PurchaseOrderStatus.DRAFT.value:
        raise ConflictError("Only draft purchase orders can be edited", code="invalid_transition")

    supplier_id = payload.supplier_id or po.supplier_id
    warehouse_id = payload.warehouse_id or po.warehouse_id
    if payload.supplier_id or payload.warehouse_id:
        _validate_supplier_warehouse(db, supplier_id, warehouse_id)
        po.supplier_id = supplier_id
        po.warehouse_id = warehouse_id

    if payload.expected_date is not None:
        po.expected_date = payload.expected_date
    if payload.notes is not None:
        po.notes = payload.notes
    if payload.shipping_fee is not None:
        po.shipping_fee = payload.shipping_fee
    if payload.tax_rate is not None:
        po.tax_rate = payload.tax_rate

    if payload.items is not None:
        _validate_products(db, [item.product_id for item in payload.items])
        po.items.clear()
        db.flush()  # delete old lines before inserting the replacements (unique constraint)
        for item in payload.items:
            po.items.append(
                PurchaseOrderItem(
                    product_id=item.product_id,
                    quantity_ordered=item.quantity_ordered,
                    unit_cost=item.unit_cost,
                    line_total=_money(Decimal(item.unit_cost) * item.quantity_ordered),
                )
            )
        db.flush()

    subtotal, tax_amount, total_amount = _totals(
        po.items,  # type: ignore[arg-type]
        Decimal(po.tax_rate),
        Decimal(po.shipping_fee),
    )
    po.subtotal = subtotal
    po.tax_amount = tax_amount
    po.total_amount = total_amount
    record_audit(
        db, user, "purchase_order.updated", "purchase_order", po.id, {"po_number": po.po_number}
    )
    db.flush()
    return po


def submit_purchase_order(db: Session, *, user: User, po_id: int) -> PurchaseOrder:
    po = _lock_po(db, po_id)
    if po.status != PurchaseOrderStatus.DRAFT.value:
        raise ConflictError(
            "Only draft purchase orders can be submitted", code="invalid_transition"
        )
    po.status = PurchaseOrderStatus.PENDING_APPROVAL.value
    record_audit(
        db, user, "purchase_order.submitted", "purchase_order", po.id, {"po_number": po.po_number}
    )
    db.flush()
    return po


def approve_purchase_order(db: Session, *, user: User, po_id: int) -> PurchaseOrder:
    po = _lock_po(db, po_id)
    if po.status != PurchaseOrderStatus.PENDING_APPROVAL.value:
        raise ConflictError(
            "Only purchase orders pending approval can be approved", code="invalid_transition"
        )
    po.status = PurchaseOrderStatus.APPROVED.value
    po.approved_at = datetime.now(UTC)
    record_audit(
        db, user, "purchase_order.approved", "purchase_order", po.id, {"po_number": po.po_number}
    )
    db.flush()
    return po


def cancel_purchase_order(db: Session, *, user: User, po_id: int) -> PurchaseOrder:
    po = _lock_po(db, po_id)
    if po.status not in {
        PurchaseOrderStatus.DRAFT.value,
        PurchaseOrderStatus.PENDING_APPROVAL.value,
        PurchaseOrderStatus.APPROVED.value,
        PurchaseOrderStatus.PARTIALLY_RECEIVED.value,
    }:
        raise ConflictError("This purchase order cannot be cancelled", code="invalid_transition")
    if po.status == PurchaseOrderStatus.PARTIALLY_RECEIVED.value:
        raise ConflictError(
            "Partially received purchase orders cannot be cancelled; receive the balance instead",
            code="invalid_transition",
        )
    po.status = PurchaseOrderStatus.CANCELLED.value
    po.cancelled_at = datetime.now(UTC)
    record_audit(
        db, user, "purchase_order.cancelled", "purchase_order", po.id, {"po_number": po.po_number}
    )
    db.flush()
    return po


def receive_purchase_order(
    db: Session, *, user: User, po_id: int, payload: ReceiveRequest
) -> PurchaseOrder:
    po = _lock_po(db, po_id)
    if po.status not in {
        PurchaseOrderStatus.APPROVED.value,
        PurchaseOrderStatus.PARTIALLY_RECEIVED.value,
    }:
        raise ConflictError(
            "Only approved purchase orders can be received", code="invalid_transition"
        )

    items_by_id = {item.id: item for item in po.items}
    for entry in payload.items:
        item = items_by_id.get(entry.item_id)
        if item is None:
            raise ValidationFailure(f"Line {entry.item_id} does not belong to this purchase order")
        remaining = item.quantity_ordered - item.quantity_received
        if entry.quantity > remaining:
            raise ValidationFailure(
                f"Cannot receive {entry.quantity} units for {item.product.sku}; "
                f"only {remaining} remaining"
            )

    warehouse = db.get(Warehouse, po.warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")
    if not warehouse.is_active:
        raise ConflictError("Warehouse is inactive")

    # Pre-lock every affected inventory row in ascending product order so
    # concurrent receipts cannot deadlock on differently ordered PO lines.
    for product_id in sorted({items_by_id[entry.item_id].product_id for entry in payload.items}):
        inventory_service.get_or_create_inventory(db, product_id, po.warehouse_id, lock=True)

    # Validate everything before mutating stock so the receipt is atomic.
    for entry in payload.items:
        item = items_by_id[entry.item_id]
        inventory_service.receive_stock(
            db,
            user=user,
            product_id=item.product_id,
            warehouse_id=po.warehouse_id,
            quantity=entry.quantity,
            reference_type="purchase_order",
            reference_id=po.id,
            reference_number=po.po_number,
            reason=f"Received against purchase order {po.po_number}",
        )
        item.quantity_received += entry.quantity

    db.flush()
    all_received = all(item.quantity_received == item.quantity_ordered for item in po.items)
    any_received = any(item.quantity_received > 0 for item in po.items)
    if all_received:
        po.status = PurchaseOrderStatus.RECEIVED.value
        po.completed_at = datetime.now(UTC)
    elif any_received:
        po.status = PurchaseOrderStatus.PARTIALLY_RECEIVED.value

    record_audit(
        db,
        user,
        "purchase_order.received",
        "purchase_order",
        po.id,
        {
            "po_number": po.po_number,
            "lines": [entry.model_dump() for entry in payload.items],
            "status": po.status,
        },
    )
    db.flush()
    return po
