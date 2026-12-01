"""Inventory levels, manual adjustments and the movement ledger."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.errors import NotFoundError
from app.core.pagination import paginate
from app.models.product import Product
from app.models.user import User
from app.models.warehouse import Inventory, InventoryMovement, Warehouse
from app.schemas.catalog import (
    InventoryAdjustment,
    InventoryMinStockUpdate,
    InventoryResponse,
    MovementResponse,
)
from app.schemas.common import Page, page_response
from app.services import inventory as inventory_service
from app.services.audit import record_audit

router = APIRouter(tags=["Inventory"])

ReadInventory = Annotated[User, Depends(require_permission("inventory:read"))]
WriteInventory = Annotated[User, Depends(require_permission("inventory:write"))]
ReadMovements = Annotated[User, Depends(require_permission("movements:read"))]


@router.get("/inventory", response_model=Page[InventoryResponse])
def list_inventory(
    db: DbSession,
    _: ReadInventory,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    warehouse_id: int | None = None,
    category_id: int | None = None,
    low_stock: bool = False,
    include_zero: bool = False,
    sort: str = Query("product", pattern="^(product|available|on_hand|value)$"),
) -> dict:
    stmt = (
        select(Inventory)
        .join(Product, Product.id == Inventory.product_id)
        .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
    )
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Product.name).like(pattern),
                func.lower(Product.sku).like(pattern),
            )
        )
    if warehouse_id:
        stmt = stmt.where(Inventory.warehouse_id == warehouse_id)
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if low_stock:
        stmt = stmt.where(
            Inventory.min_stock_level > 0,
            (Inventory.quantity_on_hand - Inventory.quantity_reserved) <= Inventory.min_stock_level,
        )
    if not include_zero:
        stmt = stmt.where(Inventory.quantity_on_hand > 0)
    if sort == "available":
        stmt = stmt.order_by((Inventory.quantity_on_hand - Inventory.quantity_reserved).asc())
    elif sort == "on_hand":
        stmt = stmt.order_by(Inventory.quantity_on_hand.desc())
    elif sort == "value":
        stmt = stmt.order_by((Inventory.quantity_on_hand * Product.cost_price).desc())
    else:
        stmt = stmt.order_by(Product.name)
    rows, total = paginate(db, stmt, page, page_size)
    return page_response(
        [InventoryResponse.model_validate(row) for row in rows], total, page, page_size
    )


@router.post("/inventory/adjust", response_model=InventoryResponse)
def adjust_inventory(
    payload: InventoryAdjustment, db: DbSession, actor: WriteInventory
) -> InventoryResponse:
    inventory = inventory_service.adjust_stock(
        db,
        user=actor,
        product_id=payload.product_id,
        warehouse_id=payload.warehouse_id,
        movement_type=payload.movement_type,
        quantity=payload.quantity,
        reason=payload.reason,
        min_stock_level=payload.min_stock_level,
    )
    record_audit(
        db,
        actor,
        "inventory.adjusted",
        "inventory",
        inventory.id,
        {
            "product_id": payload.product_id,
            "warehouse_id": payload.warehouse_id,
            "movement_type": payload.movement_type,
            "quantity": payload.quantity,
            "reason": payload.reason,
        },
    )
    db.commit()
    db.refresh(inventory)
    return InventoryResponse.model_validate(inventory)


@router.patch("/inventory/{inventory_id}", response_model=InventoryResponse)
def update_min_stock(
    inventory_id: int, payload: InventoryMinStockUpdate, db: DbSession, actor: WriteInventory
) -> InventoryResponse:
    inventory = db.get(Inventory, inventory_id)
    if inventory is None:
        raise NotFoundError("Inventory record not found")
    inventory.min_stock_level = payload.min_stock_level
    record_audit(
        db,
        actor,
        "inventory.min_stock_updated",
        "inventory",
        inventory.id,
        {"min_stock_level": payload.min_stock_level},
    )
    db.commit()
    db.refresh(inventory)
    return InventoryResponse.model_validate(inventory)


@router.get("/movements", response_model=Page[MovementResponse])
def list_movements(
    db: DbSession,
    _: ReadMovements,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    product_id: int | None = None,
    warehouse_id: int | None = None,
    movement_type: str | None = None,
    q: str | None = None,
    days: int | None = Query(default=None, ge=1, le=365),
) -> dict:
    stmt = select(InventoryMovement).join(Product, Product.id == InventoryMovement.product_id)
    if product_id:
        stmt = stmt.where(InventoryMovement.product_id == product_id)
    if warehouse_id:
        stmt = stmt.where(InventoryMovement.warehouse_id == warehouse_id)
    if movement_type:
        stmt = stmt.where(InventoryMovement.movement_type == movement_type)
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Product.name).like(pattern),
                func.lower(Product.sku).like(pattern),
                func.lower(func.coalesce(InventoryMovement.reference_number, "")).like(pattern),
            )
        )
    if days:
        stmt = stmt.where(InventoryMovement.created_at >= datetime.now(UTC) - timedelta(days=days))
    stmt = stmt.order_by(InventoryMovement.created_at.desc(), InventoryMovement.id.desc())
    rows, total = paginate(db, stmt, page, page_size)
    items = []
    for row in rows:
        schema = MovementResponse.model_validate(row)
        schema.user_name = row.user.full_name if row.user else None
        items.append(schema)
    return page_response(items, total, page, page_size)
