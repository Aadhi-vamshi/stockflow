"""Dashboard and reporting schemas."""

from datetime import date, datetime

from pydantic import BaseModel

from app.schemas.catalog import MovementResponse
from app.schemas.common import Money
from app.schemas.sales import OrderListItem


class DashboardSummary(BaseModel):
    total_products: int
    active_products: int
    archived_products: int
    total_warehouses: int
    active_warehouses: int
    units_on_hand: int
    units_reserved: int
    units_available: int
    inventory_value: Money
    retail_value: Money
    low_stock_count: int
    pending_orders: int
    confirmed_orders: int
    picking_orders: int
    packed_orders: int
    shipped_orders: int
    orders_today: int
    orders_30d: int
    revenue_30d: Money
    open_purchase_orders: int
    customers_count: int
    suppliers_count: int
    transfers_in_transit: int


class OrderTrendPoint(BaseModel):
    date: date
    orders: int
    revenue: Money


class StatusCount(BaseModel):
    status: str
    count: int


class WarehousePerformance(BaseModel):
    warehouse_id: int
    code: str
    name: str
    city: str
    orders: int
    units_shipped: int
    revenue: Money
    inventory_value: Money
    low_stock_count: int


class LowStockItem(BaseModel):
    product_id: int
    sku: str
    product_name: str
    warehouse_id: int
    warehouse_name: str
    quantity_on_hand: int
    quantity_reserved: int
    quantity_available: int
    min_stock_level: int
    shortage: int
    unit_cost: Money


class TopProduct(BaseModel):
    product_id: int
    sku: str
    name: str
    units_sold: int
    revenue: Money


class DashboardResponse(BaseModel):
    summary: DashboardSummary
    order_trend: list[OrderTrendPoint]
    status_breakdown: list[StatusCount]
    warehouse_performance: list[WarehousePerformance]
    low_stock: list[LowStockItem]
    recent_movements: list[MovementResponse]
    recent_orders: list[OrderListItem]
    top_products: list[TopProduct]


class InventoryValuationRow(BaseModel):
    product_id: int
    sku: str
    product_name: str
    category: str
    warehouse_id: int
    warehouse_name: str
    quantity_on_hand: int
    quantity_reserved: int
    quantity_available: int
    unit_cost: Money
    unit_price: Money
    cost_value: Money
    retail_value: Money


class InventoryValuationReport(BaseModel):
    rows: list[InventoryValuationRow]
    total_units: int
    total_cost_value: Money
    total_retail_value: Money
    potential_margin: Money


class LowStockItemReport(LowStockItem):
    pass


class WarehouseStockRow(BaseModel):
    warehouse_id: int
    code: str
    name: str
    city: str
    sku_count: int
    units_on_hand: int
    units_reserved: int
    units_available: int
    low_stock_count: int
    inventory_value: Money


class OrderVolumeRow(BaseModel):
    period: date
    orders: int
    units: int
    revenue: Money
    cancelled: int


class BestSellerRow(BaseModel):
    product_id: int
    sku: str
    name: str
    category: str
    units_sold: int
    orders: int
    revenue: Money


class PurchaseHistoryRow(BaseModel):
    purchase_order_id: int
    po_number: str
    supplier: str
    warehouse: str
    status: str
    order_date: date
    units_ordered: int
    units_received: int
    total_amount: Money


class FulfillmentPerformance(BaseModel):
    total_orders: int
    delivered_orders: int
    cancelled_orders: int
    cancelled_rate: float
    avg_confirm_to_ship_hours: float | None
    avg_ship_to_deliver_hours: float | None
    avg_total_cycle_hours: float | None
    shipments_by_carrier: list[dict]
    status_counts: list[StatusCount]


class WarehousePerformanceRow(BaseModel):
    warehouse_id: int
    code: str
    name: str
    orders: int
    delivered_orders: int
    units_shipped: int
    revenue: Money
    avg_ship_hours: float | None
    inventory_value: Money
    low_stock_count: int


class ActivityEntry(BaseModel):
    id: int
    action: str
    entity_type: str
    entity_id: int | None
    user_email: str
    details: dict
    created_at: datetime
