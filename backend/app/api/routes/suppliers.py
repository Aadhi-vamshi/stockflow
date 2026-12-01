"""Supplier management."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select

from app.core.constants import PurchaseOrderStatus
from app.core.deps import DbSession, require_permission
from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import paginate
from app.models.supplier import PurchaseOrder, Supplier
from app.models.user import User
from app.schemas.common import Page, page_response
from app.schemas.procurement import SupplierCreate, SupplierResponse, SupplierUpdate
from app.services.audit import record_audit
from app.services.numbering import next_number

router = APIRouter(prefix="/suppliers", tags=["Suppliers"])

ReadSuppliers = Annotated[User, Depends(require_permission("suppliers:read"))]
WriteSuppliers = Annotated[User, Depends(require_permission("suppliers:write"))]


def _stats(db: DbSession, supplier_ids: list[int]) -> dict[int, tuple[int, float]]:
    if not supplier_ids:
        return {}
    rows = db.execute(
        select(
            PurchaseOrder.supplier_id,
            func.count(PurchaseOrder.id),
            func.coalesce(
                func.sum(func.coalesce(PurchaseOrder.total_amount, 0)),
                0,
            ),
        )
        .where(
            PurchaseOrder.supplier_id.in_(supplier_ids),
            PurchaseOrder.status != PurchaseOrderStatus.CANCELLED.value,
        )
        .group_by(PurchaseOrder.supplier_id)
    ).all()
    return {row[0]: (row[1], float(row[2] or 0)) for row in rows}


@router.get("", response_model=Page[SupplierResponse])
def list_suppliers(
    db: DbSession,
    _: ReadSuppliers,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    is_active: bool | None = None,
) -> dict:
    stmt = select(Supplier).order_by(Supplier.name)
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Supplier.name).like(pattern),
                func.lower(Supplier.email).like(pattern),
                func.lower(Supplier.code).like(pattern),
                func.lower(Supplier.city).like(pattern),
            )
        )
    if is_active is not None:
        stmt = stmt.where(Supplier.is_active.is_(is_active))
    suppliers, total = paginate(db, stmt, page, page_size)
    stats = _stats(db, [supplier.id for supplier in suppliers])
    items = []
    for supplier in suppliers:
        schema = SupplierResponse.model_validate(supplier)
        count, spend = stats.get(supplier.id, (0, 0.0))
        schema.purchase_order_count = count
        schema.total_purchases = spend
        items.append(schema)
    return page_response(items, total, page, page_size)


@router.get("/{supplier_id}", response_model=SupplierResponse)
def get_supplier(supplier_id: int, db: DbSession, _: ReadSuppliers) -> SupplierResponse:
    supplier = db.get(Supplier, supplier_id)
    if supplier is None:
        raise NotFoundError("Supplier not found")
    schema = SupplierResponse.model_validate(supplier)
    count, spend = _stats(db, [supplier.id]).get(supplier.id, (0, 0.0))
    schema.purchase_order_count = count
    schema.total_purchases = spend
    return schema


@router.post("", response_model=SupplierResponse, status_code=201)
def create_supplier(
    payload: SupplierCreate, db: DbSession, actor: WriteSuppliers
) -> SupplierResponse:
    supplier = Supplier(code=next_number(db, "supplier", "SUP"), **payload.model_dump())
    db.add(supplier)
    db.flush()
    record_audit(db, actor, "supplier.created", "supplier", supplier.id, {"name": supplier.name})
    db.commit()
    db.refresh(supplier)
    return SupplierResponse.model_validate(supplier)


@router.patch("/{supplier_id}", response_model=SupplierResponse)
def update_supplier(
    supplier_id: int, payload: SupplierUpdate, db: DbSession, actor: WriteSuppliers
) -> SupplierResponse:
    supplier = db.get(Supplier, supplier_id)
    if supplier is None:
        raise NotFoundError("Supplier not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_active") is False:
        open_pos = db.scalar(
            select(func.count(PurchaseOrder.id)).where(
                PurchaseOrder.supplier_id == supplier.id,
                PurchaseOrder.status.in_(
                    [
                        PurchaseOrderStatus.PENDING_APPROVAL.value,
                        PurchaseOrderStatus.APPROVED.value,
                        PurchaseOrderStatus.PARTIALLY_RECEIVED.value,
                    ]
                ),
            )
        )
        if open_pos:
            raise ConflictError(
                "Suppliers with open purchase orders cannot be deactivated",
                code="supplier_has_open_orders",
            )
    for field, value in data.items():
        setattr(supplier, field, value)
    record_audit(db, actor, "supplier.updated", "supplier", supplier.id, {})
    db.commit()
    db.refresh(supplier)
    return SupplierResponse.model_validate(supplier)
