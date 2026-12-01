"""Warehouse-to-warehouse stock transfers."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.constants import MovementType, TransferStatus
from app.core.errors import ConflictError, NotFoundError
from app.models.product import Product
from app.models.transfer import StockTransfer, StockTransferItem
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.transfer import TransferCreate
from app.services import inventory as inventory_service
from app.services.audit import record_audit
from app.services.numbering import next_number


def _lock_transfer(db: Session, transfer_id: int) -> StockTransfer:
    transfer = db.scalar(
        select(StockTransfer).where(StockTransfer.id == transfer_id).with_for_update()
    )
    if transfer is None:
        raise NotFoundError("Transfer not found")
    return transfer


def _items(transfer: StockTransfer) -> list[tuple[int, int]]:
    return [(item.product_id, item.quantity) for item in transfer.items]


def create_transfer(db: Session, *, user: User, payload: TransferCreate) -> StockTransfer:
    source = db.get(Warehouse, payload.source_warehouse_id)
    destination = db.get(Warehouse, payload.destination_warehouse_id)
    if source is None or destination is None:
        raise NotFoundError("Source or destination warehouse not found")
    if not source.is_active or not destination.is_active:
        raise ConflictError("Transfers require active source and destination warehouses")

    products = {
        product.id: product
        for product in db.scalars(
            select(Product).where(Product.id.in_([i.product_id for i in payload.items]))
        ).all()
    }
    for item in payload.items:
        product = products.get(item.product_id)
        if product is None:
            raise NotFoundError(f"Product {item.product_id} not found")
        if product.is_archived:
            raise ConflictError(f"{product.sku} is archived")

    transfer = StockTransfer(
        transfer_number=next_number(db, "stock_transfer", "TRF"),
        source_warehouse_id=source.id,
        destination_warehouse_id=destination.id,
        status=TransferStatus.REQUESTED.value,
        notes=payload.notes,
        created_by=user.id,
        items=[
            StockTransferItem(product_id=item.product_id, quantity=item.quantity)
            for item in payload.items
        ],
    )
    db.add(transfer)
    db.flush()
    record_audit(
        db,
        user,
        "transfer.requested",
        "stock_transfer",
        transfer.id,
        {
            "transfer_number": transfer.transfer_number,
            "source": source.code,
            "destination": destination.code,
        },
    )
    db.flush()
    return transfer


def approve_transfer(db: Session, *, user: User, transfer_id: int) -> StockTransfer:
    transfer = _lock_transfer(db, transfer_id)
    if transfer.status != TransferStatus.REQUESTED.value:
        raise ConflictError("Only requested transfers can be approved", code="invalid_transition")

    inventory_service.reserve_transfer_stock(
        db,
        user=user,
        warehouse_id=transfer.source_warehouse_id,
        items=_items(transfer),
        transfer_id=transfer.id,
        transfer_number=transfer.transfer_number,
    )
    transfer.status = TransferStatus.APPROVED.value
    transfer.approved_at = datetime.now(UTC)
    transfer.approved_by = user.id
    record_audit(
        db,
        user,
        "transfer.approved",
        "stock_transfer",
        transfer.id,
        {"transfer_number": transfer.transfer_number},
    )
    db.flush()
    return transfer


def dispatch_transfer(db: Session, *, user: User, transfer_id: int) -> StockTransfer:
    transfer = _lock_transfer(db, transfer_id)
    if transfer.status != TransferStatus.APPROVED.value:
        raise ConflictError("Only approved transfers can be dispatched", code="invalid_transition")

    inventory_service.dispatch_transfer_stock(
        db,
        user=user,
        warehouse_id=transfer.source_warehouse_id,
        items=_items(transfer),
        transfer_id=transfer.id,
        transfer_number=transfer.transfer_number,
    )
    transfer.status = TransferStatus.IN_TRANSIT.value
    transfer.dispatched_at = datetime.now(UTC)
    transfer.dispatched_by = user.id
    record_audit(
        db,
        user,
        "transfer.dispatched",
        "stock_transfer",
        transfer.id,
        {"transfer_number": transfer.transfer_number},
    )
    db.flush()
    return transfer


def receive_transfer(db: Session, *, user: User, transfer_id: int) -> StockTransfer:
    transfer = _lock_transfer(db, transfer_id)
    if transfer.status != TransferStatus.IN_TRANSIT.value:
        raise ConflictError("Only in-transit transfers can be received", code="invalid_transition")

    inventory_service.receive_transfer_stock(
        db,
        user=user,
        warehouse_id=transfer.destination_warehouse_id,
        items=_items(transfer),
        transfer_id=transfer.id,
        transfer_number=transfer.transfer_number,
    )
    transfer.status = TransferStatus.RECEIVED.value
    transfer.received_at = datetime.now(UTC)
    transfer.received_by = user.id
    record_audit(
        db,
        user,
        "transfer.received",
        "stock_transfer",
        transfer.id,
        {"transfer_number": transfer.transfer_number},
    )
    db.flush()
    return transfer


def cancel_transfer(db: Session, *, user: User, transfer_id: int, reason: str) -> StockTransfer:
    transfer = _lock_transfer(db, transfer_id)
    if transfer.status not in {
        TransferStatus.REQUESTED.value,
        TransferStatus.APPROVED.value,
    }:
        raise ConflictError(
            "Only requested or approved transfers can be cancelled", code="invalid_transition"
        )
    if transfer.status == TransferStatus.APPROVED.value:
        inventory_service.release_reservations(
            db,
            user=user,
            warehouse_id=transfer.source_warehouse_id,
            items=_items(transfer),
            reference_type="stock_transfer",
            reference_id=transfer.id,
            reference_number=transfer.transfer_number,
            reason=f"Transfer {transfer.transfer_number} cancelled: {reason}",
        )
    transfer.status = TransferStatus.CANCELLED.value
    transfer.cancelled_at = datetime.now(UTC)
    transfer.cancel_reason = reason
    record_audit(
        db,
        user,
        "transfer.cancelled",
        "stock_transfer",
        transfer.id,
        {"transfer_number": transfer.transfer_number, "reason": reason},
    )
    db.flush()
    return transfer


def unused_movement_reference() -> str:  # pragma: no cover - keeps enum import meaningful
    return MovementType.TRANSFER_DISPATCH.value
