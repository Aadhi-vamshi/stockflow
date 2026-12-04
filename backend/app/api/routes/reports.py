"""Dashboard aggregates and downloadable reports."""

import csv
import io
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select

from app.core.deps import DbSession, require_permission
from app.core.errors import ValidationFailure
from app.core.version import APP_VERSION
from app.models.product import Product
from app.models.user import User
from app.models.warehouse import InventoryMovement
from app.schemas.analytics import (
    DashboardResponse,
    FulfillmentPerformance,
    InventoryValuationReport,
    WarehousePerformanceRow,
    WarehouseStockRow,
)
from app.schemas.catalog import MovementResponse
from app.services import analytics

router = APIRouter(tags=["Dashboard & Reports"])

ReadDashboard = Annotated[User, Depends(require_permission("dashboard:read"))]
ReadReports = Annotated[User, Depends(require_permission("reports:read"))]


@router.get("/dashboard", response_model=DashboardResponse)
def dashboard(db: DbSession, _: ReadDashboard) -> DashboardResponse:
    data = analytics.get_dashboard(db)
    movements: list[MovementResponse] = []
    for movement in data["recent_movements"]:
        schema = MovementResponse.model_validate(movement)
        schema.user_name = movement.user.full_name if movement.user else None
        movements.append(schema)
    data["recent_movements"] = movements
    return DashboardResponse.model_validate(data)


def _range(start: date | None, end: date | None) -> tuple[date, date]:
    end_date = end or date.today()
    start_date = start or (end_date - timedelta(days=30))
    if start_date > end_date:
        raise ValidationFailure("Start date must be before the end date")
    if (end_date - start_date).days > 730:
        raise ValidationFailure("Date range cannot exceed two years")
    return start_date, end_date


@router.get("/reports/inventory-valuation", response_model=InventoryValuationReport)
def inventory_valuation(
    db: DbSession,
    _: ReadReports,
    warehouse_id: int | None = None,
    category_id: int | None = None,
    search: str | None = None,
) -> InventoryValuationReport:
    return InventoryValuationReport.model_validate(
        analytics.inventory_valuation(
            db, warehouse_id=warehouse_id, category_id=category_id, search=search
        )
    )


@router.get("/reports/low-stock", response_model=list[dict])
def low_stock(db: DbSession, _: ReadReports, warehouse_id: int | None = None) -> list[dict]:
    return analytics.low_stock_report(db, warehouse_id=warehouse_id)


@router.get("/reports/stock-by-warehouse", response_model=list[WarehouseStockRow])
def stock_by_warehouse(db: DbSession, _: ReadReports) -> list[WarehouseStockRow]:
    return [WarehouseStockRow.model_validate(row) for row in analytics.stock_by_warehouse(db)]


@router.get("/reports/order-volume", response_model=list[dict])
def order_volume(
    db: DbSession,
    _: ReadReports,
    start: date | None = None,
    end: date | None = None,
    granularity: str = Query("day", pattern="^(day|week|month)$"),
    warehouse_id: int | None = None,
) -> list[dict]:
    start_date, end_date = _range(start, end)
    return analytics.order_volume(
        db, start=start_date, end=end_date, granularity=granularity, warehouse_id=warehouse_id
    )


@router.get("/reports/best-sellers", response_model=list[dict])
def best_sellers(
    db: DbSession,
    _: ReadReports,
    start: date | None = None,
    end: date | None = None,
    limit: int = Query(20, ge=1, le=100),
    warehouse_id: int | None = None,
) -> list[dict]:
    start_date, end_date = _range(start, end)
    return analytics.best_sellers(
        db, start=start_date, end=end_date, limit=limit, warehouse_id=warehouse_id
    )


@router.get("/reports/purchase-history", response_model=list[dict])
def purchase_history(
    db: DbSession,
    _: ReadReports,
    supplier_id: int | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
) -> list[dict]:
    return analytics.purchase_history(db, supplier_id=supplier_id, status=status_filter)


@router.get("/reports/fulfillment-performance", response_model=FulfillmentPerformance)
def fulfillment_performance(db: DbSession, _: ReadReports) -> FulfillmentPerformance:
    return FulfillmentPerformance.model_validate(analytics.fulfillment_performance(db))


@router.get("/reports/warehouse-performance", response_model=list[WarehousePerformanceRow])
def warehouse_performance(db: DbSession, _: ReadReports) -> list[WarehousePerformanceRow]:
    return [
        WarehousePerformanceRow.model_validate(row)
        for row in analytics.warehouse_performance_report(db)
    ]


@router.get("/activity", response_model=list[dict])
def activity(db: DbSession, _: ReadDashboard, limit: int = Query(15, ge=1, le=100)) -> list[dict]:
    return analytics.recent_activity(db, limit=limit)


@router.get("/system/info", response_model=dict)
def system_info(db: DbSession, _: ReadDashboard) -> dict:
    from app.core.config import settings

    return {
        "name": "StockFlow",
        "version": APP_VERSION,
        "environment": settings.environment,
        "api_prefix": "/api",
        "database": "PostgreSQL",
        "authentication": "JWT bearer tokens",
        "demo_data_enabled": settings.seed_demo_data,
        "docs_url": "/api/docs",
    }


# --- CSV exports -----------------------------------------------------------------
def _csv_cell(value):
    """Neutralise spreadsheet formula prefixes in exported text cells."""
    if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + value
    return value


def _csv_response(filename: str, headers: list[str], rows: list[list]) -> StreamingResponse:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    writer.writerows([[_csv_cell(value) for value in row] for row in rows])
    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/reports/export/inventory-valuation.csv")
def export_valuation(
    db: DbSession,
    _: ReadReports,
    warehouse_id: int | None = None,
    category_id: int | None = None,
    search: str | None = None,
) -> StreamingResponse:
    report = analytics.inventory_valuation(
        db, warehouse_id=warehouse_id, category_id=category_id, search=search
    )
    return _csv_response(
        f"stockflow-inventory-valuation-{date.today().isoformat()}.csv",
        [
            "SKU",
            "Product",
            "Category",
            "Warehouse",
            "On hand",
            "Reserved",
            "Available",
            "Unit cost",
            "Unit price",
            "Cost value",
            "Retail value",
        ],
        [
            [
                row["sku"],
                row["product_name"],
                row["category"],
                row["warehouse_name"],
                row["quantity_on_hand"],
                row["quantity_reserved"],
                row["quantity_available"],
                row["unit_cost"],
                row["unit_price"],
                row["cost_value"],
                row["retail_value"],
            ]
            for row in report["rows"]
        ],
    )


@router.get("/reports/export/low-stock.csv")
def export_low_stock(
    db: DbSession, _: ReadReports, warehouse_id: int | None = None
) -> StreamingResponse:
    rows = analytics.low_stock_report(db, warehouse_id=warehouse_id)
    return _csv_response(
        f"stockflow-low-stock-{date.today().isoformat()}.csv",
        [
            "SKU",
            "Product",
            "Warehouse",
            "On hand",
            "Reserved",
            "Available",
            "Minimum",
            "Shortage",
        ],
        [
            [
                row["sku"],
                row["product_name"],
                row["warehouse_name"],
                row["quantity_on_hand"],
                row["quantity_reserved"],
                row["quantity_available"],
                row["min_stock_level"],
                row["shortage"],
            ]
            for row in rows
        ],
    )


@router.get("/reports/export/best-sellers.csv")
def export_best_sellers(
    db: DbSession,
    _: ReadReports,
    start: date | None = None,
    end: date | None = None,
    warehouse_id: int | None = None,
) -> StreamingResponse:
    start_date, end_date = _range(start, end)
    rows = analytics.best_sellers(db, start=start_date, end=end_date, warehouse_id=warehouse_id)
    return _csv_response(
        f"stockflow-best-sellers-{start_date}-{end_date}.csv",
        ["SKU", "Product", "Category", "Units sold", "Orders", "Revenue"],
        [
            [
                row["sku"],
                row["name"],
                row["category"],
                row["units_sold"],
                row["orders"],
                row["revenue"],
            ]
            for row in rows
        ],
    )


@router.get("/reports/export/purchase-history.csv")
def export_purchase_history(
    db: DbSession,
    _: ReadReports,
    supplier_id: int | None = None,
    status: str | None = None,
) -> StreamingResponse:
    rows = analytics.purchase_history(db, supplier_id=supplier_id, status=status)
    return _csv_response(
        f"stockflow-purchase-history-{date.today().isoformat()}.csv",
        [
            "PO number",
            "Supplier",
            "Warehouse",
            "Status",
            "Order date",
            "Ordered",
            "Received",
            "Total",
        ],
        [
            [
                row["po_number"],
                row["supplier"],
                row["warehouse"],
                row["status"],
                row["order_date"],
                row["units_ordered"],
                row["units_received"],
                row["total_amount"],
            ]
            for row in rows
        ],
    )


@router.get("/reports/export/movements.csv")
def export_movements(
    db: DbSession,
    _: ReadReports,
    days: int = Query(30, ge=1, le=365),
    warehouse_id: int | None = None,
    movement_type: str | None = None,
    q: str | None = None,
) -> StreamingResponse:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    stmt = (
        select(InventoryMovement)
        .join(Product, Product.id == InventoryMovement.product_id)
        .where(InventoryMovement.created_at >= cutoff)
    )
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
    movements = db.scalars(stmt.order_by(InventoryMovement.created_at.desc()).limit(20000)).all()
    return _csv_response(
        f"stockflow-movements-{date.today().isoformat()}.csv",
        [
            "Timestamp",
            "SKU",
            "Product",
            "Warehouse",
            "Type",
            "Qty change",
            "Reserved change",
            "On hand after",
            "Reference",
            "Reason",
            "User",
        ],
        [
            [
                movement.created_at.isoformat(),
                movement.product.sku,
                movement.product.name,
                movement.warehouse.name,
                movement.movement_type,
                movement.quantity,
                movement.reserved_delta,
                movement.quantity_after,
                movement.reference_number or "",
                movement.reason or "",
                movement.user.email if movement.user else "system",
            ]
            for movement in movements
        ],
    )
