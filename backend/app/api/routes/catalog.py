"""Product catalogue, categories and warehouse routes."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import case, func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import paginate
from app.models.product import Category, Product
from app.models.user import User
from app.models.warehouse import Inventory, Warehouse
from app.schemas.catalog import (
    CategoryCreate,
    CategoryResponse,
    CategoryUpdate,
    InventoryResponse,
    ProductCreate,
    ProductDetail,
    ProductResponse,
    ProductUpdate,
    ProductWithStock,
    WarehouseCreate,
    WarehouseResponse,
    WarehouseUpdate,
    WarehouseWithStats,
)
from app.schemas.common import Page, page_response
from app.services import analytics
from app.services.audit import record_audit

router = APIRouter(tags=["Catalogue"])

ReadProducts = Annotated[User, Depends(require_permission("products:read"))]
WriteProducts = Annotated[User, Depends(require_permission("products:write"))]
ReadCategories = Annotated[User, Depends(require_permission("categories:read"))]
WriteCategories = Annotated[User, Depends(require_permission("categories:write"))]
ReadWarehouses = Annotated[User, Depends(require_permission("warehouses:read"))]
WriteWarehouses = Annotated[User, Depends(require_permission("warehouses:write"))]


# --- Categories -----------------------------------------------------------------
@router.get("/categories", response_model=list[CategoryResponse])
def list_categories(db: DbSession, _: ReadCategories) -> list[CategoryResponse]:
    counts = dict(
        db.execute(
            select(Product.category_id, func.count(Product.id)).group_by(Product.category_id)
        ).all()
    )
    categories = db.scalars(select(Category).order_by(Category.name)).all()
    result = []
    for category in categories:
        schema = CategoryResponse.model_validate(category)
        schema.product_count = counts.get(category.id, 0)
        result.append(schema)
    return result


@router.post("/categories", response_model=CategoryResponse, status_code=201)
def create_category(
    payload: CategoryCreate, db: DbSession, actor: WriteCategories
) -> CategoryResponse:
    name = payload.name.strip()
    if db.scalar(select(Category).where(func.lower(Category.name) == name.lower())):
        raise ConflictError("A category with this name already exists", code="duplicate_category")
    category = Category(name=name, description=payload.description)
    db.add(category)
    db.flush()
    record_audit(db, actor, "category.created", "category", category.id, {"name": name})
    db.commit()
    db.refresh(category)
    return CategoryResponse.model_validate(category)


@router.patch("/categories/{category_id}", response_model=CategoryResponse)
def update_category(
    category_id: int, payload: CategoryUpdate, db: DbSession, actor: WriteCategories
) -> CategoryResponse:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found")
    if payload.name is not None:
        name = payload.name.strip()
        duplicate = db.scalar(
            select(Category).where(
                func.lower(Category.name) == name.lower(), Category.id != category.id
            )
        )
        if duplicate:
            raise ConflictError("A category with this name already exists")
        category.name = name
    if payload.description is not None:
        category.description = payload.description
    record_audit(db, actor, "category.updated", "category", category.id, {})
    db.commit()
    db.refresh(category)
    return CategoryResponse.model_validate(category)


@router.delete("/categories/{category_id}", response_model=CategoryResponse)
def delete_category(category_id: int, db: DbSession, actor: WriteCategories) -> CategoryResponse:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found")
    product_count = db.scalar(
        select(func.count(Product.id)).where(Product.category_id == category.id)
    )
    if product_count:
        raise ConflictError(
            f"Category still contains {product_count} product(s). Move them first.",
            code="category_in_use",
        )
    record_audit(db, actor, "category.deleted", "category", category.id, {"name": category.name})
    db.delete(category)
    db.commit()
    return CategoryResponse(id=category_id, name=category.name, description=category.description)


# --- Products -------------------------------------------------------------------
def _stock_aggregates(db: DbSession, product_ids: list[int]) -> dict[int, dict]:
    if not product_ids:
        return {}
    available = Inventory.quantity_on_hand - Inventory.quantity_reserved
    rows = db.execute(
        select(
            Inventory.product_id,
            func.coalesce(func.sum(Inventory.quantity_on_hand), 0),
            func.coalesce(func.sum(Inventory.quantity_reserved), 0),
            func.count(Inventory.id),
            func.count(
                case(
                    (
                        (Inventory.min_stock_level > 0) & (available <= Inventory.min_stock_level),
                        1,
                    )
                )
            ),
        )
        .where(Inventory.product_id.in_(product_ids))
        .group_by(Inventory.product_id)
    ).all()
    return {
        row[0]: {
            "total_on_hand": int(row[1] or 0),
            "total_reserved": int(row[2] or 0),
            "total_available": int((row[1] or 0) - (row[2] or 0)),
            "warehouse_count": row[3] or 0,
            "is_low_stock": bool(row[4]),
        }
        for row in rows
    }


@router.get("/products", response_model=Page[ProductWithStock])
def list_products(
    db: DbSession,
    _: ReadProducts,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    category_id: int | None = None,
    status: str = Query("active", pattern="^(active|archived|all)$"),
    low_stock: bool = False,
    sort: str = Query("name", pattern="^(name|sku|price|created)$"),
) -> dict:
    stmt = select(Product)
    if status == "active":
        stmt = stmt.where(Product.is_archived.is_(False))
    elif status == "archived":
        stmt = stmt.where(Product.is_archived.is_(True))
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Product.name).like(pattern),
                func.lower(Product.sku).like(pattern),
            )
        )
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if low_stock:
        available_expr = Inventory.quantity_on_hand - Inventory.quantity_reserved
        stmt = stmt.where(
            Product.id.in_(
                select(Inventory.product_id).where(
                    Inventory.min_stock_level > 0,
                    available_expr <= Inventory.min_stock_level,
                )
            )
        )
    order_by = {
        "name": Product.name.asc(),
        "sku": Product.sku.asc(),
        "price": Product.selling_price.desc(),
        "created": Product.created_at.desc(),
    }[sort]
    stmt = stmt.order_by(order_by)

    products, total = paginate(db, stmt, page, page_size)
    aggregates = _stock_aggregates(db, [p.id for p in products])
    items = []
    for product in products:
        schema = ProductWithStock.model_validate(product)
        for key, value in aggregates.get(product.id, {}).items():
            setattr(schema, key, value)
        items.append(schema)
    return page_response(items, total, page, page_size)


@router.get("/products/{product_id}", response_model=ProductDetail)
def get_product(product_id: int, db: DbSession, _: ReadProducts) -> ProductDetail:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    schema = ProductDetail.model_validate(product)
    aggregates = _stock_aggregates(db, [product.id]).get(product.id, {})
    for key, value in aggregates.items():
        setattr(schema, key, value)
    stock_rows = db.scalars(
        select(Inventory)
        .where(Inventory.product_id == product.id)
        .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
        .order_by(Warehouse.name)
    ).all()
    schema.stock_levels = [InventoryResponse.model_validate(row) for row in stock_rows]
    return schema


def _validate_category(db: DbSession, category_id: int) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found")
    return category


@router.post("/products", response_model=ProductResponse, status_code=201)
def create_product(payload: ProductCreate, db: DbSession, actor: WriteProducts) -> ProductResponse:
    sku = payload.sku.strip().upper()
    if db.scalar(select(Product).where(func.upper(Product.sku) == sku)):
        raise ConflictError(f"SKU {sku} already exists", code="duplicate_sku")
    _validate_category(db, payload.category_id)
    product = Product(
        sku=sku,
        name=payload.name.strip(),
        description=payload.description,
        category_id=payload.category_id,
        cost_price=payload.cost_price,
        selling_price=payload.selling_price,
        unit=payload.unit,
        is_archived=False,
    )
    db.add(product)
    db.flush()
    record_audit(
        db,
        actor,
        "product.created",
        "product",
        product.id,
        {"sku": sku, "name": product.name},
    )
    db.commit()
    db.refresh(product)
    return ProductResponse.model_validate(product)


@router.patch("/products/{product_id}", response_model=ProductResponse)
def update_product(
    product_id: int, payload: ProductUpdate, db: DbSession, actor: WriteProducts
) -> ProductResponse:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    if payload.sku is not None:
        sku = payload.sku.strip().upper()
        duplicate = db.scalar(
            select(Product).where(func.upper(Product.sku) == sku, Product.id != product.id)
        )
        if duplicate:
            raise ConflictError(f"SKU {sku} already exists", code="duplicate_sku")
        product.sku = sku
    if payload.category_id is not None:
        _validate_category(db, payload.category_id)
        product.category_id = payload.category_id
    for field in ("name", "description", "cost_price", "selling_price", "unit"):
        value = getattr(payload, field)
        if value is not None:
            setattr(product, field, value.strip() if isinstance(value, str) else value)
    record_audit(db, actor, "product.updated", "product", product.id, {"sku": product.sku})
    db.commit()
    db.refresh(product)
    return ProductResponse.model_validate(product)


@router.post("/products/{product_id}/archive", response_model=ProductResponse)
def archive_product(product_id: int, db: DbSession, actor: WriteProducts) -> ProductResponse:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    product.is_archived = True
    record_audit(db, actor, "product.archived", "product", product.id, {"sku": product.sku})
    db.commit()
    db.refresh(product)
    return ProductResponse.model_validate(product)


@router.post("/products/{product_id}/restore", response_model=ProductResponse)
def restore_product(product_id: int, db: DbSession, actor: WriteProducts) -> ProductResponse:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    product.is_archived = False
    record_audit(db, actor, "product.restored", "product", product.id, {"sku": product.sku})
    db.commit()
    db.refresh(product)
    return ProductResponse.model_validate(product)


# --- Warehouses -----------------------------------------------------------------
@router.get("/warehouses", response_model=list[WarehouseWithStats])
def list_warehouses(
    db: DbSession,
    _: ReadWarehouses,
    include_inactive: bool = True,
    q: str | None = None,
) -> list[WarehouseWithStats]:
    stmt = select(Warehouse).order_by(Warehouse.name)
    if not include_inactive:
        stmt = stmt.where(Warehouse.is_active.is_(True))
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Warehouse.name).like(pattern),
                func.lower(Warehouse.code).like(pattern),
                func.lower(Warehouse.city).like(pattern),
            )
        )
    warehouses = db.scalars(stmt).all()
    stats = {row["warehouse_id"]: row for row in analytics.stock_by_warehouse(db)}
    result = []
    for warehouse in warehouses:
        schema = WarehouseWithStats.model_validate(warehouse)
        row = stats.get(warehouse.id, {})
        schema.sku_count = row.get("sku_count", 0)
        schema.units_on_hand = row.get("units_on_hand", 0)
        schema.units_reserved = row.get("units_reserved", 0)
        schema.low_stock_count = row.get("low_stock_count", 0)
        schema.inventory_value = row.get("inventory_value", 0)
        result.append(schema)
    return result


@router.get("/warehouses/{warehouse_id}", response_model=WarehouseWithStats)
def get_warehouse(warehouse_id: int, db: DbSession, _: ReadWarehouses) -> WarehouseWithStats:
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")
    schema = WarehouseWithStats.model_validate(warehouse)
    row = next(
        (item for item in analytics.stock_by_warehouse(db) if item["warehouse_id"] == warehouse.id),
        {},
    )
    for field in (
        "sku_count",
        "units_on_hand",
        "units_reserved",
        "low_stock_count",
        "inventory_value",
    ):
        setattr(schema, field, row.get(field, 0))
    return schema


@router.post("/warehouses", response_model=WarehouseResponse, status_code=201)
def create_warehouse(
    payload: WarehouseCreate, db: DbSession, actor: WriteWarehouses
) -> WarehouseResponse:
    code = payload.code.strip().upper()
    if db.scalar(select(Warehouse).where(func.upper(Warehouse.code) == code)):
        raise ConflictError(f"Warehouse code {code} already exists", code="duplicate_code")
    data = payload.model_dump()
    data["code"] = code
    warehouse = Warehouse(**data)
    db.add(warehouse)
    db.flush()
    record_audit(db, actor, "warehouse.created", "warehouse", warehouse.id, {"code": code})
    db.commit()
    db.refresh(warehouse)
    return WarehouseResponse.model_validate(warehouse)


@router.patch("/warehouses/{warehouse_id}", response_model=WarehouseResponse)
def update_warehouse(
    warehouse_id: int, payload: WarehouseUpdate, db: DbSession, actor: WriteWarehouses
) -> WarehouseResponse:
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise NotFoundError("Warehouse not found")
    data = payload.model_dump(exclude_unset=True)
    if "code" in data and data["code"]:
        code = data["code"].strip().upper()
        duplicate = db.scalar(
            select(Warehouse).where(
                func.upper(Warehouse.code) == code, Warehouse.id != warehouse.id
            )
        )
        if duplicate:
            raise ConflictError(f"Warehouse code {code} already exists")
        data["code"] = code
    if data.get("is_active") is False:
        stock = db.execute(
            select(
                func.coalesce(func.sum(Inventory.quantity_on_hand), 0),
                func.coalesce(func.sum(Inventory.quantity_reserved), 0),
            ).where(Inventory.warehouse_id == warehouse.id)
        ).one()
        if stock[0] > 0 or stock[1] > 0:
            raise ConflictError(
                "Warehouses holding stock cannot be deactivated. Transfer or clear stock first.",
                code="warehouse_has_stock",
            )
    for field, value in data.items():
        setattr(warehouse, field, value)
    record_audit(db, actor, "warehouse.updated", "warehouse", warehouse.id, data)
    db.commit()
    db.refresh(warehouse)
    return WarehouseResponse.model_validate(warehouse)
