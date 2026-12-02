"""Customer, order and shipment schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, model_validator

from app.schemas.catalog import ProductBrief, WarehouseBrief
from app.schemas.common import Money, ORMModel


class CustomerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    company: str = Field(default="", max_length=160)
    email: str = Field(min_length=3, max_length=255)
    phone: str = Field(default="", max_length=40)
    address_line1: str = Field(default="", max_length=200)
    city: str = Field(default="", max_length=80)
    state: str = Field(default="", max_length=80)
    postal_code: str = Field(default="", max_length=20)
    country: str = Field(default="India", max_length=80)
    notes: str = Field(default="", max_length=2000)


class CustomerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    company: str | None = Field(default=None, max_length=160)
    email: str | None = Field(default=None, min_length=3, max_length=255)
    phone: str | None = Field(default=None, max_length=40)
    address_line1: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None


class CustomerBrief(ORMModel):
    id: int
    code: str
    name: str
    company: str
    email: str
    phone: str


class CustomerResponse(ORMModel):
    id: int
    code: str
    name: str
    company: str
    email: str
    phone: str
    address_line1: str
    city: str
    state: str
    postal_code: str
    country: str
    notes: str
    is_active: bool
    created_at: datetime
    order_count: int = 0
    total_spend: Money = Decimal("0")


# --- Orders ---------------------------------------------------------------------
class OrderItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0, le=10000)


class OrderCreate(BaseModel):
    customer_id: int
    warehouse_id: int
    items: list[OrderItemCreate] = Field(min_length=1, max_length=50)
    notes: str = Field(default="", max_length=2000)
    shipping_fee: Decimal = Field(default=0, ge=0)
    tax_rate: Decimal = Field(default=18, ge=0, le=100)

    @model_validator(mode="after")
    def _no_duplicate_products(self) -> "OrderCreate":
        ids = [item.product_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each product may appear only once per order")
        return self


class OrderItemResponse(ORMModel):
    id: int
    product_id: int
    quantity: int
    picked_quantity: int
    unit_price: Money
    line_total: Money
    product: ProductBrief


class ShipmentResponse(ORMModel):
    id: int
    shipment_number: str
    carrier: str
    tracking_number: str
    status: str
    notes: str
    shipped_at: datetime | None
    delivered_at: datetime | None


class OrderResponse(ORMModel):
    id: int
    order_number: str
    customer: CustomerBrief
    warehouse: WarehouseBrief
    status: str
    subtotal: Money
    tax_rate: Money
    tax_amount: Money
    shipping_fee: Money
    total_amount: Money
    notes: str
    items: list[OrderItemResponse]
    shipment: ShipmentResponse | None
    created_at: datetime
    updated_at: datetime
    confirmed_at: datetime | None
    packing_started_at: datetime | None
    packed_at: datetime | None
    shipped_at: datetime | None
    delivered_at: datetime | None
    cancelled_at: datetime | None
    cancel_reason: str | None
    created_by_name: str | None = None


class OrderStatusUpdate(BaseModel):
    status: str
    reason: str | None = Field(default=None, max_length=500)


class CancelOrderRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class PickItem(BaseModel):
    order_item_id: int
    picked_quantity: int = Field(ge=0)


class PickRequest(BaseModel):
    items: list[PickItem] = Field(min_length=1)
    complete: bool = False

    @model_validator(mode="after")
    def _no_duplicate_order_items(self) -> "PickRequest":
        ids = [item.order_item_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each order item may appear only once per pick request")
        return self


class ShipRequest(BaseModel):
    carrier: str = Field(min_length=2, max_length=80)
    tracking_number: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=1000)


class DeliverRequest(BaseModel):
    notes: str = Field(default="", max_length=1000)


class OrderListItem(ORMModel):
    id: int
    order_number: str
    customer: CustomerBrief
    warehouse: WarehouseBrief
    status: str
    total_amount: Money
    item_count: int = 0
    total_units: int = 0
    created_at: datetime
    shipped_at: datetime | None
    delivered_at: datetime | None
