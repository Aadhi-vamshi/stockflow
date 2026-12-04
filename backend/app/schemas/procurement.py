"""Supplier and purchase order schemas."""

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, model_validator

from app.schemas.catalog import ProductBrief, WarehouseBrief
from app.schemas.common import Money, ORMModel


class SupplierCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    contact_name: str = Field(default="", max_length=120)
    email: str = Field(min_length=3, max_length=255)
    phone: str = Field(default="", max_length=40)
    address_line1: str = Field(default="", max_length=200)
    city: str = Field(default="", max_length=80)
    state: str = Field(default="", max_length=80)
    postal_code: str = Field(default="", max_length=20)
    country: str = Field(default="India", max_length=80)
    payment_terms: str = Field(default="Net 30", max_length=80)
    notes: str = Field(default="", max_length=2000)


class SupplierUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    contact_name: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, min_length=3, max_length=255)
    phone: str | None = Field(default=None, max_length=40)
    address_line1: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default=None, max_length=80)
    payment_terms: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None


class SupplierBrief(ORMModel):
    id: int
    code: str
    name: str


class SupplierResponse(ORMModel):
    id: int
    code: str
    name: str
    contact_name: str
    email: str
    phone: str
    address_line1: str
    city: str
    state: str
    postal_code: str
    country: str
    payment_terms: str
    notes: str
    is_active: bool
    created_at: datetime
    purchase_order_count: int = 0
    total_purchases: Money = Decimal("0")


# --- Purchase orders ------------------------------------------------------------
class PurchaseOrderItemCreate(BaseModel):
    product_id: int
    quantity_ordered: int = Field(gt=0, le=100000)
    unit_cost: Decimal = Field(ge=0)


class PurchaseOrderCreate(BaseModel):
    supplier_id: int
    warehouse_id: int
    order_date: date | None = None
    expected_date: date | None = None
    notes: str = Field(default="", max_length=2000)
    shipping_fee: Decimal = Field(default=0, ge=0)
    tax_rate: Decimal = Field(default=18, ge=0, le=100)
    items: list[PurchaseOrderItemCreate] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def _no_duplicate_products(self) -> "PurchaseOrderCreate":
        ids = [item.product_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each product may appear only once per purchase order")
        return self


class PurchaseOrderItemUpdate(BaseModel):
    item_id: int
    quantity_ordered: int = Field(gt=0, le=100000)
    unit_cost: Decimal = Field(ge=0)


class PurchaseOrderUpdate(BaseModel):
    supplier_id: int | None = None
    warehouse_id: int | None = None
    expected_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)
    shipping_fee: Decimal | None = Field(default=None, ge=0)
    tax_rate: Decimal | None = Field(default=None, ge=0, le=100)
    items: list[PurchaseOrderItemCreate] | None = None

    @model_validator(mode="after")
    def _no_duplicate_products(self) -> "PurchaseOrderUpdate":
        if self.items is not None:
            ids = [item.product_id for item in self.items]
            if len(ids) != len(set(ids)):
                raise ValueError("Each product may appear only once per purchase order")
        return self


class PurchaseOrderItemResponse(ORMModel):
    id: int
    product_id: int
    quantity_ordered: int
    quantity_received: int
    unit_cost: Money
    line_total: Money
    product: ProductBrief


class PurchaseOrderResponse(ORMModel):
    id: int
    po_number: str
    supplier: SupplierBrief
    warehouse: WarehouseBrief
    status: str
    order_date: date
    expected_date: date | None
    subtotal: Money
    tax_amount: Money
    shipping_fee: Money
    total_amount: Money
    notes: str
    items: list[PurchaseOrderItemResponse]
    created_at: datetime
    approved_at: datetime | None
    completed_at: datetime | None
    cancelled_at: datetime | None
    created_by_name: str | None = None


class ReceiveItem(BaseModel):
    item_id: int
    quantity: int = Field(gt=0, le=100000)


class ReceiveRequest(BaseModel):
    items: list[ReceiveItem] = Field(min_length=1)
    notes: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def _no_duplicate_items(self) -> "ReceiveRequest":
        ids = [item.item_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each purchase order line may be received once per request")
        return self
