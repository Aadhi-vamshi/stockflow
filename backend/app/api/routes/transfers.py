"""Stock transfer routes."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.errors import NotFoundError
from app.core.pagination import paginate
from app.models.transfer import StockTransfer
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.common import Page, page_response
from app.schemas.transfer import (
    TransferCancelRequest,
    TransferCreate,
    TransferResponse,
)
from app.services import transfers
from app.services.audit import record_audit

router = APIRouter(prefix="/transfers", tags=["Transfers"])

ReadTransfers = Annotated[User, Depends(require_permission("transfers:read"))]
WriteTransfers = Annotated[User, Depends(require_permission("transfers:write"))]


def _to_response(transfer: StockTransfer) -> TransferResponse:
    schema = TransferResponse.model_validate(transfer)
    schema.total_units = sum(item.quantity for item in transfer.items)
    return schema


@router.get("", response_model=Page[TransferResponse])
def list_transfers(
    db: DbSession,
    _: ReadTransfers,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    warehouse_id: int | None = None,
) -> dict:
    stmt = select(StockTransfer)
    if status_filter:
        stmt = stmt.where(StockTransfer.status == status_filter)
    if warehouse_id:
        stmt = stmt.where(
            or_(
                StockTransfer.source_warehouse_id == warehouse_id,
                StockTransfer.destination_warehouse_id == warehouse_id,
            )
        )
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.join(Warehouse, Warehouse.id == StockTransfer.source_warehouse_id).where(
            or_(
                func.lower(StockTransfer.transfer_number).like(pattern),
                func.lower(Warehouse.name).like(pattern),
            )
        )
    stmt = stmt.order_by(StockTransfer.created_at.desc(), StockTransfer.id.desc())
    rows, total = paginate(db, stmt, page, page_size)
    return page_response([_to_response(row) for row in rows], total, page, page_size)


@router.get("/{transfer_id}", response_model=TransferResponse)
def get_transfer(transfer_id: int, db: DbSession, _: ReadTransfers) -> TransferResponse:
    transfer = db.get(StockTransfer, transfer_id)
    if transfer is None:
        raise NotFoundError("Transfer not found")
    return _to_response(transfer)


@router.post("", response_model=TransferResponse, status_code=201)
def create_transfer(
    payload: TransferCreate, db: DbSession, actor: WriteTransfers
) -> TransferResponse:
    transfer = transfers.create_transfer(db, user=actor, payload=payload)
    db.commit()
    db.refresh(transfer)
    return _to_response(transfer)


@router.post("/{transfer_id}/approve", response_model=TransferResponse)
def approve_transfer(transfer_id: int, db: DbSession, actor: WriteTransfers) -> TransferResponse:
    transfer = transfers.approve_transfer(db, user=actor, transfer_id=transfer_id)
    db.commit()
    db.refresh(transfer)
    return _to_response(transfer)


@router.post("/{transfer_id}/dispatch", response_model=TransferResponse)
def dispatch_transfer(transfer_id: int, db: DbSession, actor: WriteTransfers) -> TransferResponse:
    transfer = transfers.dispatch_transfer(db, user=actor, transfer_id=transfer_id)
    db.commit()
    db.refresh(transfer)
    return _to_response(transfer)


@router.post("/{transfer_id}/receive", response_model=TransferResponse)
def receive_transfer(transfer_id: int, db: DbSession, actor: WriteTransfers) -> TransferResponse:
    transfer = transfers.receive_transfer(db, user=actor, transfer_id=transfer_id)
    db.commit()
    db.refresh(transfer)
    return _to_response(transfer)


@router.post("/{transfer_id}/cancel", response_model=TransferResponse)
def cancel_transfer(
    transfer_id: int, payload: TransferCancelRequest, db: DbSession, actor: WriteTransfers
) -> TransferResponse:
    transfer = transfers.cancel_transfer(
        db, user=actor, transfer_id=transfer_id, reason=payload.reason
    )
    record_audit(
        db,
        actor,
        "transfer.cancel_requested",
        "stock_transfer",
        transfer.id,
        {"reason": payload.reason},
    )
    db.commit()
    db.refresh(transfer)
    return _to_response(transfer)
