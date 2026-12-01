"""Inventory operations: adjustments, reservations and the movement ledger.

Every function that changes stock takes row-level locks (SELECT ... FOR UPDATE)
in a deterministic product order, then recalculates availability *inside* the
transaction before writing. This is the foundation of oversell prevention.
"""

from collections.abc import Iterable
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.constants import MovementType
from app.core.errors import ConflictError, InsufficientStockError, NotFoundError, ValidationFailure
from app.models.product import Product
from app.models.user import User
from app.models.warehouse import Inventory, InventoryMovement, Warehouse

MANUAL_MOVEMENT_TYPES = {
    MovementType.INITIAL_STOCK,
    MovementType.STOCK_RECEIPT,
    MovementType.DAMAGE,
    MovementType.CORRECTION,
    MovementType.RETURN,
}

NEGATIVE_ONLY_TYPES = {MovementType.DAMAGE}


def get_or_create_inventory(
    db: Session, product_id: int, warehouse_id: int, *, lock: bool = True
) -> Inventory:
    """Insert-if-missing then lock the row (safe under concurrent creation)."""
    db.execute(
        pg_insert(Inventory)
        .values(
            product_id=product_id,
            warehouse_id=warehouse_id,
            quantity_on_hand=0,
            quantity_reserved=0,
            min_stock_level=0,
        )
        .on_conflict_do_nothing(index_elements=["product_id", "warehouse_id"])
    )
    db.flush()
    stmt = select(Inventory).where(
        Inventory.product_id == product_id, Inventory.warehouse_id == warehouse_id
    )
    if lock:
        stmt = stmt.with_for_update()
    inventory = db.scalar(stmt)
    if inventory is None:  # pragma: no cover - defensive
        raise NotFoundError("Inventory record could not be created")
    return inventory


def _lock_inventory_rows(
    db: Session, warehouse_id: int, product_ids: Iterable[int]
) -> dict[int, Inventory]:
    """Lock every relevant inventory row in ascending product order (deadlock-safe)."""
    ordered_ids = sorted(set(product_ids))
    if not ordered_ids:
        return {}
    rows = db.scalars(
        select(Inventory)
        .where(
            Inventory.warehouse_id == warehouse_id,
            Inventory.product_id.in_(ordered_ids),
        )
        .order_by(Inventory.product_id)
        .with_for_update()
    ).all()
    return {row.product_id: row for row in rows}


def record_movement(
    db: Session,
    *,
    inventory: Inventory,
    movement_type: str,
    quantity: int,
    reserved_delta: int,
    user: User | None,
    reason: str | None = None,
    reference_type: str | None = None,
    reference_id: int | None = None,
    reference_number: str | None = None,
) -> InventoryMovement:
    movement = InventoryMovement(
        product_id=inventory.product_id,
        warehouse_id=inventory.warehouse_id,
        movement_type=movement_type,
        quantity=quantity,
        reserved_delta=reserved_delta,
        quantity_after=inventory.quantity_on_hand,
        reference_type=reference_type,
        reference_id=reference_id,
        reference_number=reference_number,
        reason=reason,
        user_id=user.id if user else None,
    )
    db.add(movement)
    return movement


def adjust_stock(
    db: Session,
    *,
    user: User,
    product_id: int,
    warehouse_id: int,
    movement_type: str,
    quantity: int,
    reason: str,
    min_stock_level: int | None = None,
) -> Inventory:
    if movement_type not in MANUAL_MOVEMENT_TYPES:
        raise ValidationFailure(
            "Manual adjustments support initial_stock, stock_receipt, damage, correction and return"
        )
    if quantity == 0:
        raise ValidationFailure("Adjustment quantity cannot be zero")
    if movement_type in NEGATIVE_ONLY_TYPES and quantity > 0:
        raise ValidationFailure("Damage records must use a negative quantity")

    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    if product.is_archived:
        raise ConflictError("Archived products cannot receive stock adjustments")
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")
    if not warehouse.is_active:
        raise ConflictError("Warehouse is inactive")

    inventory = get_or_create_inventory(db, product_id, warehouse_id, lock=True)
    new_on_hand = inventory.quantity_on_hand + quantity
    if new_on_hand < 0:
        raise ConflictError(
            f"Adjustment would set on-hand stock below zero (current {inventory.quantity_on_hand})",
            code="negative_stock",
        )
    if new_on_hand < inventory.quantity_reserved:
        raise ConflictError(
            f"On-hand stock cannot fall below reserved quantity ({inventory.quantity_reserved})",
            code="reserved_stock_conflict",
        )
    inventory.quantity_on_hand = new_on_hand
    if min_stock_level is not None:
        inventory.min_stock_level = min_stock_level

    record_movement(
        db,
        inventory=inventory,
        movement_type=movement_type,
        quantity=quantity,
        reserved_delta=0,
        user=user,
        reason=reason,
        reference_type="adjustment",
    )
    db.flush()
    return inventory


def reserve_stock(
    db: Session,
    *,
    user: User | None,
    warehouse_id: int,
    items: list[tuple[int, int]],
    reference_type: str,
    reference_id: int,
    reference_number: str,
    reason: str = "",
) -> None:
    """Atomically reserve stock for every item or fail the whole operation."""
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")

    product_ids = [product_id for product_id, _ in items]
    quantities = dict(items)
    rows = _lock_inventory_rows(db, warehouse_id, product_ids)

    for product_id, quantity in quantities.items():
        inventory = rows.get(product_id)
        if inventory is None:
            product = db.get(Product, product_id)
            sku = product.sku if product else str(product_id)
            raise InsufficientStockError(sku, quantity, 0, warehouse.name)
        available = inventory.quantity_on_hand - inventory.quantity_reserved
        if available < quantity:
            raise InsufficientStockError(inventory.product.sku, quantity, available, warehouse.name)

    # All items validated while holding every row lock — now write atomically.
    for product_id, quantity in quantities.items():
        inventory = rows[product_id]
        inventory.quantity_reserved += quantity
        record_movement(
            db,
            inventory=inventory,
            movement_type=MovementType.RESERVATION.value,
            quantity=0,
            reserved_delta=quantity,
            user=user,
            reason=reason or f"Reserved for {reference_number}",
            reference_type=reference_type,
            reference_id=reference_id,
            reference_number=reference_number,
        )
    db.flush()


def release_reservations(
    db: Session,
    *,
    user: User | None,
    warehouse_id: int,
    items: list[tuple[int, int]],
    reference_type: str,
    reference_id: int,
    reference_number: str,
    reason: str,
) -> None:
    """Release reserved stock exactly once (caller guarantees the state transition)."""
    rows = _lock_inventory_rows(db, warehouse_id, [product_id for product_id, _ in items])
    for product_id, quantity in items:
        inventory = rows.get(product_id)
        if inventory is None:
            raise ConflictError("Reservation inventory row is missing; cannot release stock")
        if inventory.quantity_reserved < quantity:
            raise ConflictError("Reserved quantity is lower than expected; refusing to release")
        inventory.quantity_reserved -= quantity
        record_movement(
            db,
            inventory=inventory,
            movement_type=MovementType.RESERVATION_RELEASE.value,
            quantity=0,
            reserved_delta=-quantity,
            user=user,
            reason=reason,
            reference_type=reference_type,
            reference_id=reference_id,
            reference_number=reference_number,
        )
    db.flush()


def deduct_shipped_stock(
    db: Session,
    *,
    user: User,
    warehouse_id: int,
    items: list[tuple[int, int]],
    reference_id: int,
    reference_number: str,
    reason: str = "",
) -> None:
    """Ship reserved goods: reduce both on-hand and reserved quantities."""
    rows = _lock_inventory_rows(db, warehouse_id, [product_id for product_id, _ in items])
    for product_id, quantity in items:
        inventory = rows.get(product_id)
        if inventory is None or inventory.quantity_reserved < quantity:
            raise ConflictError("Reservation is no longer valid; cannot ship this order")
        if inventory.quantity_on_hand < quantity:
            raise ConflictError("On-hand stock is lower than the shipment quantity")
        inventory.quantity_on_hand -= quantity
        inventory.quantity_reserved -= quantity
        record_movement(
            db,
            inventory=inventory,
            movement_type=MovementType.SHIPMENT.value,
            quantity=-quantity,
            reserved_delta=-quantity,
            user=user,
            reason=reason or f"Shipped on {reference_number}",
            reference_type="order",
            reference_id=reference_id,
            reference_number=reference_number,
        )
    db.flush()


def receive_stock(
    db: Session,
    *,
    user: User,
    product_id: int,
    warehouse_id: int,
    quantity: int,
    reference_type: str,
    reference_id: int,
    reference_number: str,
    reason: str = "",
) -> Inventory:
    if quantity <= 0:
        raise ValidationFailure("Received quantity must be greater than zero")
    inventory = get_or_create_inventory(db, product_id, warehouse_id, lock=True)
    inventory.quantity_on_hand += quantity
    record_movement(
        db,
        inventory=inventory,
        movement_type=MovementType.STOCK_RECEIPT.value,
        quantity=quantity,
        reserved_delta=0,
        user=user,
        reason=reason or f"Received against {reference_number}",
        reference_type=reference_type,
        reference_id=reference_id,
        reference_number=reference_number,
    )
    db.flush()
    return inventory


def reserve_transfer_stock(
    db: Session,
    *,
    user: User,
    warehouse_id: int,
    items: list[tuple[int, int]],
    transfer_id: int,
    transfer_number: str,
) -> None:
    reserve_stock(
        db,
        user=user,
        warehouse_id=warehouse_id,
        items=items,
        reference_type="stock_transfer",
        reference_id=transfer_id,
        reference_number=transfer_number,
        reason="Transfer approved — stock reserved at source",
    )


def dispatch_transfer_stock(
    db: Session,
    *,
    user: User,
    warehouse_id: int,
    items: list[tuple[int, int]],
    transfer_id: int,
    transfer_number: str,
) -> None:
    rows = _lock_inventory_rows(db, warehouse_id, [product_id for product_id, _ in items])
    for product_id, quantity in items:
        inventory = rows.get(product_id)
        if inventory is None or inventory.quantity_reserved < quantity:
            raise ConflictError("Transfer reservation is invalid; cannot dispatch")
        if inventory.quantity_on_hand < quantity:
            raise ConflictError("On-hand stock is lower than the transfer quantity")
        inventory.quantity_on_hand -= quantity
        inventory.quantity_reserved -= quantity
        record_movement(
            db,
            inventory=inventory,
            movement_type=MovementType.TRANSFER_DISPATCH.value,
            quantity=-quantity,
            reserved_delta=-quantity,
            user=user,
            reason=f"Dispatched on transfer {transfer_number}",
            reference_type="stock_transfer",
            reference_id=transfer_id,
            reference_number=transfer_number,
        )
    db.flush()


def receive_transfer_stock(
    db: Session,
    *,
    user: User,
    warehouse_id: int,
    items: list[tuple[int, int]],
    transfer_id: int,
    transfer_number: str,
) -> None:
    for product_id, quantity in sorted(items):
        inventory = get_or_create_inventory(db, product_id, warehouse_id, lock=True)
        inventory.quantity_on_hand += quantity
        record_movement(
            db,
            inventory=inventory,
            movement_type=MovementType.TRANSFER_RECEIPT.value,
            quantity=quantity,
            reserved_delta=0,
            user=user,
            reason=f"Received on transfer {transfer_number}",
            reference_type="stock_transfer",
            reference_id=transfer_id,
            reference_number=transfer_number,
        )
    db.flush()


def serialize_inventory_row(row: Any) -> dict:
    return {
        "id": row.id,
        "product_id": row.product_id,
        "warehouse_id": row.warehouse_id,
        "quantity_on_hand": row.quantity_on_hand,
        "quantity_reserved": row.quantity_reserved,
        "quantity_available": row.quantity_on_hand - row.quantity_reserved,
        "min_stock_level": row.min_stock_level,
        "is_low_stock": (row.quantity_on_hand - row.quantity_reserved) <= row.min_stock_level,
    }
