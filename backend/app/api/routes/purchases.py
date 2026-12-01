"""Purchase order routes."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.errors import NotFoundError
from app.core.pagination import paginate
from app.models.supplier import PurchaseOrder, Supplier
from app.models.user import User
from app.schemas.common import Page, page_response
from app.schemas.procurement import (
    PurchaseOrderCreate,
    PurchaseOrderResponse,
    PurchaseOrderUpdate,
    ReceiveRequest,
)
from app.services import purchases
from app.services.audit import record_audit

router = APIRouter(prefix="/purchase-orders", tags=["Purchase Orders"])

ReadPurchases = Annotated[User, Depends(require_permission("purchases:read"))]
WritePurchases = Annotated[User, Depends(require_permission("purchases:write"))]


def _to_response(db: DbSession, po: PurchaseOrder) -> PurchaseOrderResponse:
    schema = PurchaseOrderResponse.model_validate(po)
    if po.created_by:
        creator = db.get(User, po.created_by)
        if creator:
            schema.created_by_name = creator.full_name
    return schema


@router.get("", response_model=Page[PurchaseOrderResponse])
def list_purchase_orders(
    db: DbSession,
    _: ReadPurchases,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    supplier_id: int | None = None,
    warehouse_id: int | None = None,
) -> dict:
    stmt = select(PurchaseOrder)
    if status_filter:
        stmt = stmt.where(PurchaseOrder.status == status_filter)
    if supplier_id:
        stmt = stmt.where(PurchaseOrder.supplier_id == supplier_id)
    if warehouse_id:
        stmt = stmt.where(PurchaseOrder.warehouse_id == warehouse_id)
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.join(Supplier, Supplier.id == PurchaseOrder.supplier_id).where(
            or_(
                func.lower(PurchaseOrder.po_number).like(pattern),
                func.lower(Supplier.name).like(pattern),
            )
        )
    stmt = stmt.order_by(PurchaseOrder.created_at.desc(), PurchaseOrder.id.desc())
    rows, total = paginate(db, stmt, page, page_size)
    return page_response([_to_response(db, po) for po in rows], total, page, page_size)


@router.get("/{po_id}", response_model=PurchaseOrderResponse)
def get_purchase_order(po_id: int, db: DbSession, _: ReadPurchases) -> PurchaseOrderResponse:
    po = db.get(PurchaseOrder, po_id)
    if po is None:
        raise NotFoundError("Purchase order not found")
    return _to_response(db, po)


@router.post("", response_model=PurchaseOrderResponse, status_code=201)
def create_purchase_order(
    payload: PurchaseOrderCreate, db: DbSession, actor: WritePurchases
) -> PurchaseOrderResponse:
    po = purchases.create_purchase_order(db, user=actor, payload=payload)
    db.commit()
    db.refresh(po)
    return _to_response(db, po)


@router.patch("/{po_id}", response_model=PurchaseOrderResponse)
def update_purchase_order(
    po_id: int, payload: PurchaseOrderUpdate, db: DbSession, actor: WritePurchases
) -> PurchaseOrderResponse:
    po = purchases.update_purchase_order(db, user=actor, po_id=po_id, payload=payload)
    db.commit()
    db.refresh(po)
    return _to_response(db, po)


@router.post("/{po_id}/submit", response_model=PurchaseOrderResponse)
def submit_purchase_order(
    po_id: int, db: DbSession, actor: WritePurchases
) -> PurchaseOrderResponse:
    po = purchases.submit_purchase_order(db, user=actor, po_id=po_id)
    db.commit()
    db.refresh(po)
    return _to_response(db, po)


@router.post("/{po_id}/approve", response_model=PurchaseOrderResponse)
def approve_purchase_order(
    po_id: int, db: DbSession, actor: WritePurchases
) -> PurchaseOrderResponse:
    po = purchases.approve_purchase_order(db, user=actor, po_id=po_id)
    db.commit()
    db.refresh(po)
    return _to_response(db, po)


@router.post("/{po_id}/cancel", response_model=PurchaseOrderResponse)
def cancel_purchase_order(
    po_id: int, db: DbSession, actor: WritePurchases
) -> PurchaseOrderResponse:
    po = purchases.cancel_purchase_order(db, user=actor, po_id=po_id)
    db.commit()
    db.refresh(po)
    return _to_response(db, po)


@router.post("/{po_id}/receive", response_model=PurchaseOrderResponse)
def receive_purchase_order(
    po_id: int, payload: ReceiveRequest, db: DbSession, actor: WritePurchases
) -> PurchaseOrderResponse:
    po = purchases.receive_purchase_order(db, user=actor, po_id=po_id, payload=payload)
    record_audit(
        db,
        actor,
        "purchase_order.receipt_confirmed",
        "purchase_order",
        po.id,
        {"po_number": po.po_number},
    )
    db.commit()
    db.refresh(po)
    return _to_response(db, po)
