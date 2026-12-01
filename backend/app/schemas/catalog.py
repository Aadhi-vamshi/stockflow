"""Catalogue, warehouse and inventory schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import Money, ORMModel


# --- Categories -----------------------------------------------------------------
class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=500)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class CategoryResponse(ORMModel):
    id: int
    name: str
    description: str
    product_count: int = 0


# --- Products -------------------------------------------------------------------
class ProductCreate(BaseModel):
    sku: str = Field(min_length=2, max_length=50)
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    category_id: int
    cost_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    selling_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    unit: str = Field(default="unit", min_length=1, max_length=20)

    @field_validator("sku")
    @classmethod
    def _normalise_sku(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("selling_price")
    @classmethod
    def _price_present(cls, value: Decimal) -> Decimal:
        if value <= 0:
            raise ValueError("Selling price must be greater than zero")
        return value


class ProductUpdate(BaseModel):
    sku: str | None = Field(default=None, min_length=2, max_length=50)
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    category_id: int | None = None
    cost_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    selling_price: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    unit: str | None = Field(default=None, min_length=1, max_length=20)


class ProductBrief(ORMModel):
    id: int
    sku: str
    name: str


class ProductResponse(ORMModel):
    id: int
    sku: str
    name: str
    description: str
    category: CategoryResponse
    cost_price: Money
    selling_price: Money
    unit: str
    is_archived: bool
    created_at: datetime
    updated_at: datetime


class ProductWithStock(ProductResponse):
    total_on_hand: int = 0
    total_reserved: int = 0
    total_available: int = 0
    warehouse_count: int = 0
    is_low_stock: bool = False


# --- Warehouses -----------------------------------------------------------------
class WarehouseCreate(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=120)
    address_line1: str = Field(min_length=3, max_length=200)
    address_line2: str = Field(default="", max_length=200)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    postal_code: str = Field(min_length=3, max_length=20)
    country: str = Field(default="India", min_length=2, max_length=80)
    contact_name: str = Field(default="", max_length=120)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=255)

    @field_validator("code")
    @classmethod
    def _normalise_code(cls, value: str) -> str:
        return value.strip().upper()


class WarehouseUpdate(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=20)
    name: str | None = Field(default=None, min_length=2, max_length=120)
    address_line1: str | None = Field(default=None, min_length=3, max_length=200)
    address_line2: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    state: str | None = Field(default=None, min_length=2, max_length=80)
    postal_code: str | None = Field(default=None, min_length=3, max_length=20)
    country: str | None = Field(default=None, min_length=2, max_length=80)
    contact_name: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=255)
    is_active: bool | None = None

    @field_validator("code")
    @classmethod
    def _normalise_code(cls, value: str | None) -> str | None:
        return value.strip().upper() if value else value


class WarehouseBrief(ORMModel):
    id: int
    code: str
    name: str
    city: str


class WarehouseResponse(ORMModel):
    id: int
    code: str
    name: str
    address_line1: str
    address_line2: str
    city: str
    state: str
    postal_code: str
    country: str
    contact_name: str
    phone: str
    email: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class WarehouseWithStats(WarehouseResponse):
    sku_count: int = 0
    units_on_hand: int = 0
    units_reserved: int = 0
    low_stock_count: int = 0
    inventory_value: Money = Decimal("0")


# --- Inventory ------------------------------------------------------------------
class InventoryResponse(ORMModel):
    id: int
    product_id: int
    warehouse_id: int
    product: ProductBrief
    warehouse: WarehouseBrief
    quantity_on_hand: int
    quantity_reserved: int
    quantity_available: int
    min_stock_level: int
    is_low_stock: bool
    updated_at: datetime


class InventoryAdjustment(BaseModel):
    product_id: int
    warehouse_id: int
    movement_type: str = Field(
        description="One of: initial_stock, stock_receipt, damage, correction, return"
    )
    quantity: int = Field(description="Signed change to on-hand quantity", ne=0)
    reason: str = Field(min_length=3, max_length=500)
    min_stock_level: int | None = Field(default=None, ge=0)


class InventoryMinStockUpdate(BaseModel):
    min_stock_level: int = Field(ge=0)


class MovementResponse(ORMModel):
    id: int
    product_id: int
    warehouse_id: int
    movement_type: str
    quantity: int
    reserved_delta: int
    quantity_after: int
    reference_type: str | None
    reference_id: int | None
    reference_number: str | None
    reason: str | None
    created_at: datetime
    product: ProductBrief
    warehouse: WarehouseBrief
    user_name: str | None = None


class ProductDetail(ProductWithStock):
    stock_levels: list[InventoryResponse] = []
