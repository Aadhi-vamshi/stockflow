"""Dashboard aggregates and business reports, all derived from live data."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.core.constants import OrderStatus, PurchaseOrderStatus, TransferStatus
from app.models.customer import Customer
from app.models.order import Order, OrderItem, Shipment
from app.models.product import Category, Product
from app.models.supplier import PurchaseOrder, PurchaseOrderItem, Supplier
from app.models.transfer import StockTransfer
from app.models.warehouse import Inventory, InventoryMovement, Warehouse
from app.schemas.sales import OrderListItem

ACTIVE_ORDER_STATUSES = [
    OrderStatus.PENDING.value,
    OrderStatus.CONFIRMED.value,
    OrderStatus.PICKING.value,
    OrderStatus.PACKED.value,
    OrderStatus.SHIPPED.value,
    OrderStatus.DELIVERED.value,
]


def _low_stock_rows(
    db: Session, *, warehouse_id: int | None = None, limit: int | None = None
) -> list[dict]:
    available = Inventory.quantity_on_hand - Inventory.quantity_reserved
    stmt = (
        select(Inventory, Product, Warehouse)
        .join(Product, Product.id == Inventory.product_id)
        .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
        .where(
            Inventory.min_stock_level > 0,
            available <= Inventory.min_stock_level,
            Product.is_archived.is_(False),
            Warehouse.is_active.is_(True),
        )
        .order_by((Inventory.min_stock_level - available).desc(), Product.name)
    )
    if warehouse_id:
        stmt = stmt.where(Inventory.warehouse_id == warehouse_id)
    if limit:
        stmt = stmt.limit(limit)

    rows = []
    for inventory, product, warehouse in db.execute(stmt).all():
        avail = inventory.quantity_on_hand - inventory.quantity_reserved
        rows.append(
            {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "warehouse_id": warehouse.id,
                "warehouse_name": warehouse.name,
                "quantity_on_hand": inventory.quantity_on_hand,
                "quantity_reserved": inventory.quantity_reserved,
                "quantity_available": avail,
                "min_stock_level": inventory.min_stock_level,
                "shortage": max(inventory.min_stock_level - avail, 0),
                "unit_cost": float(product.cost_price),
            }
        )
    return rows


def _order_list_items(db: Session, orders: list[Order]) -> list[OrderListItem]:
    return [
        OrderListItem(
            id=order.id,
            order_number=order.order_number,
            customer=order.customer,
            warehouse=order.warehouse,
            status=order.status,
            total_amount=order.total_amount,
            item_count=len(order.items),
            total_units=sum(item.quantity for item in order.items),
            created_at=order.created_at,
            shipped_at=order.shipped_at,
            delivered_at=order.delivered_at,
        )
        for order in orders
    ]


def get_dashboard(db: Session) -> dict:
    now = datetime.now(UTC)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    product_total, product_active = db.execute(
        select(func.count(Product.id), func.count(case((Product.is_archived.is_(False), 1))))
    ).one()
    warehouse_total, warehouse_active = db.execute(
        select(func.count(Warehouse.id), func.count(case((Warehouse.is_active.is_(True), 1))))
    ).one()

    units_on_hand, units_reserved = db.execute(
        select(
            func.coalesce(func.sum(Inventory.quantity_on_hand), 0),
            func.coalesce(func.sum(Inventory.quantity_reserved), 0),
        )
    ).one()

    inventory_value, retail_value = db.execute(
        select(
            func.coalesce(func.sum(Inventory.quantity_on_hand * Product.cost_price), 0),
            func.coalesce(func.sum(Inventory.quantity_on_hand * Product.selling_price), 0),
        ).join(Product, Product.id == Inventory.product_id)
    ).one()

    status_counts = dict(
        db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all()
    )

    low_stock_count = (
        db.scalar(
            select(func.count(Inventory.id))
            .join(Product, Product.id == Inventory.product_id)
            .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
            .where(
                Inventory.min_stock_level > 0,
                (Inventory.quantity_on_hand - Inventory.quantity_reserved)
                <= Inventory.min_stock_level,
                Product.is_archived.is_(False),
                Warehouse.is_active.is_(True),
            )
        )
        or 0
    )

    orders_today = (
        db.scalar(select(func.count(Order.id)).where(Order.created_at >= today_start)) or 0
    )
    orders_30d = (
        db.scalar(select(func.count(Order.id)).where(Order.created_at >= now - timedelta(days=30)))
        or 0
    )
    revenue_30d = db.scalar(
        select(func.coalesce(func.sum(Order.total_amount), 0)).where(
            Order.created_at >= now - timedelta(days=30),
            Order.status != OrderStatus.CANCELLED.value,
        )
    ) or Decimal("0")

    open_purchase_orders = (
        db.scalar(
            select(func.count(PurchaseOrder.id)).where(
                PurchaseOrder.status.in_(
                    [
                        PurchaseOrderStatus.PENDING_APPROVAL.value,
                        PurchaseOrderStatus.APPROVED.value,
                        PurchaseOrderStatus.PARTIALLY_RECEIVED.value,
                    ]
                )
            )
        )
        or 0
    )
    customers_count = db.scalar(select(func.count(Customer.id))) or 0
    suppliers_count = db.scalar(select(func.count(Supplier.id))) or 0
    transfers_in_transit = (
        db.scalar(
            select(func.count(StockTransfer.id)).where(
                StockTransfer.status == TransferStatus.IN_TRANSIT.value
            )
        )
        or 0
    )

    trend_start = (now - timedelta(days=13)).replace(hour=0, minute=0, second=0, microsecond=0)
    trend_rows = db.execute(
        select(
            func.date(Order.created_at).label("day"),
            func.count(Order.id),
            func.coalesce(
                func.sum(
                    case((Order.status != OrderStatus.CANCELLED.value, Order.total_amount), else_=0)
                ),
                0,
            ),
        )
        .where(Order.created_at >= trend_start)
        .group_by(func.date(Order.created_at))
        .order_by(func.date(Order.created_at))
    ).all()
    trend_map = {row[0]: (row[1], row[2]) for row in trend_rows}
    order_trend = []
    for offset in range(14):
        day = (trend_start + timedelta(days=offset)).date()
        orders, revenue = trend_map.get(day, (0, Decimal("0")))
        order_trend.append({"date": day, "orders": orders, "revenue": float(revenue or 0)})

    order_by_warehouse = dict(
        db.execute(
            select(Order.warehouse_id, func.count(Order.id))
            .where(Order.status != OrderStatus.CANCELLED.value)
            .group_by(Order.warehouse_id)
        ).all()
    )
    revenue_by_warehouse = dict(
        db.execute(
            select(Order.warehouse_id, func.coalesce(func.sum(Order.total_amount), 0))
            .where(Order.status != OrderStatus.CANCELLED.value)
            .group_by(Order.warehouse_id)
        ).all()
    )
    units_shipped_by_warehouse = dict(
        db.execute(
            select(Order.warehouse_id, func.coalesce(func.sum(OrderItem.quantity), 0))
            .join(OrderItem, OrderItem.order_id == Order.id)
            .where(Order.shipped_at.is_not(None))
            .group_by(Order.warehouse_id)
        ).all()
    )
    inv_by_warehouse = {
        row[0]: (row[1], row[2])
        for row in db.execute(
            select(
                Inventory.warehouse_id,
                func.coalesce(func.sum(Inventory.quantity_on_hand * Product.cost_price), 0),
                func.count(
                    case(
                        (
                            and_(
                                Inventory.min_stock_level > 0,
                                (Inventory.quantity_on_hand - Inventory.quantity_reserved)
                                <= Inventory.min_stock_level,
                            ),
                            1,
                        )
                    )
                ),
            )
            .join(Product, Product.id == Inventory.product_id)
            .group_by(Inventory.warehouse_id)
        ).all()
    }

    warehouse_performance = []
    warehouses = db.scalars(
        select(Warehouse).where(Warehouse.is_active.is_(True)).order_by(Warehouse.name)
    ).all()
    for warehouse in warehouses:
        value, low = inv_by_warehouse.get(warehouse.id, (Decimal("0"), 0))
        warehouse_performance.append(
            {
                "warehouse_id": warehouse.id,
                "code": warehouse.code,
                "name": warehouse.name,
                "city": warehouse.city,
                "orders": order_by_warehouse.get(warehouse.id, 0),
                "units_shipped": units_shipped_by_warehouse.get(warehouse.id, 0),
                "revenue": float(revenue_by_warehouse.get(warehouse.id, 0) or 0),
                "inventory_value": float(value or 0),
                "low_stock_count": low or 0,
            }
        )

    recent_movements = db.scalars(
        select(InventoryMovement).order_by(InventoryMovement.created_at.desc()).limit(8)
    ).all()
    recent_orders = db.scalars(select(Order).order_by(Order.created_at.desc()).limit(6)).all()

    top_rows = db.execute(
        select(
            Product.id,
            Product.sku,
            Product.name,
            func.sum(OrderItem.quantity),
            func.sum(OrderItem.line_total),
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.status != OrderStatus.CANCELLED.value,
            Order.created_at >= now - timedelta(days=30),
        )
        .group_by(Product.id, Product.sku, Product.name)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(5)
    ).all()

    summary = {
        "total_products": product_total or 0,
        "active_products": product_active or 0,
        "archived_products": (product_total or 0) - (product_active or 0),
        "total_warehouses": warehouse_total or 0,
        "active_warehouses": warehouse_active or 0,
        "units_on_hand": int(units_on_hand or 0),
        "units_reserved": int(units_reserved or 0),
        "units_available": int((units_on_hand or 0) - (units_reserved or 0)),
        "inventory_value": float(inventory_value or 0),
        "retail_value": float(retail_value or 0),
        "low_stock_count": low_stock_count,
        "pending_orders": status_counts.get(OrderStatus.PENDING.value, 0),
        "confirmed_orders": status_counts.get(OrderStatus.CONFIRMED.value, 0),
        "picking_orders": status_counts.get(OrderStatus.PICKING.value, 0),
        "packed_orders": status_counts.get(OrderStatus.PACKED.value, 0),
        "shipped_orders": status_counts.get(OrderStatus.SHIPPED.value, 0),
        "orders_today": orders_today,
        "orders_30d": orders_30d,
        "revenue_30d": float(revenue_30d or 0),
        "open_purchase_orders": open_purchase_orders,
        "customers_count": customers_count,
        "suppliers_count": suppliers_count,
        "transfers_in_transit": transfers_in_transit,
    }

    return {
        "summary": summary,
        "order_trend": order_trend,
        "status_breakdown": [
            {"status": status.value, "count": status_counts.get(status.value, 0)}
            for status in OrderStatus
        ],
        "warehouse_performance": warehouse_performance,
        "low_stock": _low_stock_rows(db, limit=8),
        "recent_movements": recent_movements,
        "recent_orders": _order_list_items(db, list(recent_orders)),
        "top_products": [
            {
                "product_id": row[0],
                "sku": row[1],
                "name": row[2],
                "units_sold": int(row[3] or 0),
                "revenue": float(row[4] or 0),
            }
            for row in top_rows
        ],
    }


def inventory_valuation(
    db: Session,
    *,
    warehouse_id: int | None = None,
    category_id: int | None = None,
    search: str | None = None,
) -> dict:
    stmt = (
        select(Inventory, Product, Category, Warehouse)
        .join(Product, Product.id == Inventory.product_id)
        .join(Category, Category.id == Product.category_id)
        .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
        .order_by(Warehouse.name, Product.name)
    )
    if warehouse_id:
        stmt = stmt.where(Inventory.warehouse_id == warehouse_id)
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if search:
        pattern = f"%{search.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Product.name).like(pattern),
                func.lower(Product.sku).like(pattern),
            )
        )

    rows = []
    total_units = 0
    total_cost = Decimal("0")
    total_retail = Decimal("0")
    for inventory, product, category, warehouse in db.execute(stmt).all():
        cost_value = Decimal(inventory.quantity_on_hand) * Decimal(product.cost_price)
        retail_value = Decimal(inventory.quantity_on_hand) * Decimal(product.selling_price)
        total_units += inventory.quantity_on_hand
        total_cost += cost_value
        total_retail += retail_value
        rows.append(
            {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "category": category.name,
                "warehouse_id": warehouse.id,
                "warehouse_name": warehouse.name,
                "quantity_on_hand": inventory.quantity_on_hand,
                "quantity_reserved": inventory.quantity_reserved,
                "quantity_available": inventory.quantity_on_hand - inventory.quantity_reserved,
                "unit_cost": float(product.cost_price),
                "unit_price": float(product.selling_price),
                "cost_value": float(cost_value),
                "retail_value": float(retail_value),
            }
        )
    return {
        "rows": rows,
        "total_units": total_units,
        "total_cost_value": float(total_cost),
        "total_retail_value": float(total_retail),
        "potential_margin": float(total_retail - total_cost),
    }


def stock_by_warehouse(db: Session) -> list[dict]:
    rows = db.execute(
        select(
            Warehouse.id,
            Warehouse.code,
            Warehouse.name,
            Warehouse.city,
            func.count(Inventory.id),
            func.coalesce(func.sum(Inventory.quantity_on_hand), 0),
            func.coalesce(func.sum(Inventory.quantity_reserved), 0),
            func.count(
                case(
                    (
                        and_(
                            Inventory.min_stock_level > 0,
                            (Inventory.quantity_on_hand - Inventory.quantity_reserved)
                            <= Inventory.min_stock_level,
                        ),
                        1,
                    )
                )
            ),
            func.coalesce(func.sum(Inventory.quantity_on_hand * Product.cost_price), 0),
        )
        .join(Inventory, Inventory.warehouse_id == Warehouse.id, isouter=True)
        .join(Product, Product.id == Inventory.product_id, isouter=True)
        .group_by(Warehouse.id, Warehouse.code, Warehouse.name, Warehouse.city)
        .order_by(Warehouse.name)
    ).all()
    return [
        {
            "warehouse_id": row[0],
            "code": row[1],
            "name": row[2],
            "city": row[3],
            "sku_count": row[4] or 0,
            "units_on_hand": int(row[5] or 0),
            "units_reserved": int(row[6] or 0),
            "units_available": int((row[5] or 0) - (row[6] or 0)),
            "low_stock_count": row[7] or 0,
            "inventory_value": float(row[8] or 0),
        }
        for row in rows
    ]


def order_volume(
    db: Session,
    *,
    start: date,
    end: date,
    granularity: str = "day",
    warehouse_id: int | None = None,
) -> list[dict]:
    allowed = {"day": "day", "week": "week", "month": "month"}
    unit = allowed.get(granularity, "day")
    start_dt = datetime.combine(start, datetime.min.time(), tzinfo=UTC)
    end_dt = datetime.combine(end + timedelta(days=1), datetime.min.time(), tzinfo=UTC)
    period = func.date_trunc(unit, Order.created_at).label("period")

    stmt = (
        select(
            period,
            func.count(Order.id),
            func.coalesce(
                func.sum(
                    case(
                        (Order.status != OrderStatus.CANCELLED.value, OrderItem.quantity),
                        else_=0,
                    )
                ),
                0,
            ),
            func.coalesce(
                func.sum(
                    case(
                        (Order.status != OrderStatus.CANCELLED.value, OrderItem.line_total),
                        else_=0,
                    )
                ),
                0,
            ),
            func.count(case((Order.status == OrderStatus.CANCELLED.value, 1))),
        )
        .outerjoin(OrderItem, OrderItem.order_id == Order.id)
        .where(Order.created_at >= start_dt, Order.created_at < end_dt)
        .group_by(period)
        .order_by(period)
    )
    if warehouse_id:
        stmt = stmt.where(Order.warehouse_id == warehouse_id)

    return [
        {
            "period": row[0].date() if hasattr(row[0], "date") else row[0],
            "orders": row[1] or 0,
            "units": int(row[2] or 0),
            "revenue": float(row[3] or 0),
            "cancelled": row[4] or 0,
        }
        for row in db.execute(stmt).all()
    ]


def best_sellers(
    db: Session, *, start: date, end: date, limit: int = 20, warehouse_id: int | None = None
) -> list[dict]:
    start_dt = datetime.combine(start, datetime.min.time(), tzinfo=UTC)
    end_dt = datetime.combine(end + timedelta(days=1), datetime.min.time(), tzinfo=UTC)
    stmt = (
        select(
            Product.id,
            Product.sku,
            Product.name,
            Category.name,
            func.sum(OrderItem.quantity),
            func.count(func.distinct(Order.id)),
            func.sum(OrderItem.line_total),
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .join(Category, Category.id == Product.category_id)
        .where(
            Order.status != OrderStatus.CANCELLED.value,
            Order.created_at >= start_dt,
            Order.created_at < end_dt,
        )
        .group_by(Product.id, Product.sku, Product.name, Category.name)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(limit)
    )
    if warehouse_id:
        stmt = stmt.where(Order.warehouse_id == warehouse_id)
    return [
        {
            "product_id": row[0],
            "sku": row[1],
            "name": row[2],
            "category": row[3],
            "units_sold": int(row[4] or 0),
            "orders": row[5] or 0,
            "revenue": float(row[6] or 0),
        }
        for row in db.execute(stmt).all()
    ]


def purchase_history(
    db: Session, *, supplier_id: int | None = None, status: str | None = None
) -> list[dict]:
    stmt = (
        select(
            PurchaseOrder,
            Supplier.name,
            Warehouse.name,
            func.coalesce(func.sum(PurchaseOrderItem.quantity_ordered), 0),
            func.coalesce(func.sum(PurchaseOrderItem.quantity_received), 0),
        )
        .join(Supplier, Supplier.id == PurchaseOrder.supplier_id)
        .join(Warehouse, Warehouse.id == PurchaseOrder.warehouse_id)
        .outerjoin(PurchaseOrderItem, PurchaseOrderItem.purchase_order_id == PurchaseOrder.id)
        .group_by(PurchaseOrder.id, Supplier.name, Warehouse.name)
        .order_by(PurchaseOrder.order_date.desc(), PurchaseOrder.id.desc())
    )
    if supplier_id:
        stmt = stmt.where(PurchaseOrder.supplier_id == supplier_id)
    if status:
        stmt = stmt.where(PurchaseOrder.status == status)
    return [
        {
            "purchase_order_id": row[0].id,
            "po_number": row[0].po_number,
            "supplier": row[1],
            "warehouse": row[2],
            "status": row[0].status,
            "order_date": row[0].order_date,
            "units_ordered": int(row[3] or 0),
            "units_received": int(row[4] or 0),
            "total_amount": float(row[0].total_amount),
        }
        for row in db.execute(stmt).all()
    ]


def fulfillment_performance(db: Session) -> dict:
    total_orders = db.scalar(select(func.count(Order.id))) or 0
    delivered = (
        db.scalar(select(func.count(Order.id)).where(Order.status == OrderStatus.DELIVERED.value))
        or 0
    )
    cancelled = (
        db.scalar(select(func.count(Order.id)).where(Order.status == OrderStatus.CANCELLED.value))
        or 0
    )

    def avg_hours(start_col, end_col) -> float | None:
        value = db.scalar(
            select(func.avg(func.extract("epoch", end_col - start_col) / 3600.0)).where(
                start_col.is_not(None), end_col.is_not(None)
            )
        )
        return round(float(value), 2) if value is not None else None

    carrier_rows = db.execute(
        select(Shipment.carrier, func.count(Shipment.id))
        .group_by(Shipment.carrier)
        .order_by(func.count(Shipment.id).desc())
    ).all()
    status_counts = dict(
        db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all()
    )
    return {
        "total_orders": total_orders,
        "delivered_orders": delivered,
        "cancelled_orders": cancelled,
        "cancelled_rate": round((cancelled / total_orders) * 100, 2) if total_orders else 0.0,
        "avg_confirm_to_ship_hours": avg_hours(Order.confirmed_at, Order.shipped_at),
        "avg_ship_to_deliver_hours": avg_hours(Order.shipped_at, Order.delivered_at),
        "avg_total_cycle_hours": avg_hours(Order.created_at, Order.delivered_at),
        "shipments_by_carrier": [{"carrier": row[0], "shipments": row[1]} for row in carrier_rows],
        "status_counts": [
            {"status": status.value, "count": status_counts.get(status.value, 0)}
            for status in OrderStatus
        ],
    }


def warehouse_performance_report(db: Session) -> list[dict]:
    orders_by_wh = dict(
        db.execute(
            select(Order.warehouse_id, func.count(Order.id)).group_by(Order.warehouse_id)
        ).all()
    )
    delivered_by_wh = dict(
        db.execute(
            select(Order.warehouse_id, func.count(Order.id))
            .where(Order.status == OrderStatus.DELIVERED.value)
            .group_by(Order.warehouse_id)
        ).all()
    )
    revenue_by_wh = dict(
        db.execute(
            select(Order.warehouse_id, func.coalesce(func.sum(Order.total_amount), 0))
            .where(Order.status != OrderStatus.CANCELLED.value)
            .group_by(Order.warehouse_id)
        ).all()
    )
    ship_hours = dict(
        db.execute(
            select(
                Order.warehouse_id,
                func.avg(func.extract("epoch", Order.shipped_at - Order.confirmed_at) / 3600.0),
            )
            .where(Order.confirmed_at.is_not(None), Order.shipped_at.is_not(None))
            .group_by(Order.warehouse_id)
        ).all()
    )
    units_by_wh = dict(
        db.execute(
            select(Order.warehouse_id, func.coalesce(func.sum(OrderItem.quantity), 0))
            .join(OrderItem, OrderItem.order_id == Order.id)
            .where(Order.shipped_at.is_not(None))
            .group_by(Order.warehouse_id)
        ).all()
    )
    inv_rows = {
        row[0]: (row[1], row[2])
        for row in db.execute(
            select(
                Inventory.warehouse_id,
                func.coalesce(func.sum(Inventory.quantity_on_hand * Product.cost_price), 0),
                func.count(
                    case(
                        (
                            and_(
                                Inventory.min_stock_level > 0,
                                (Inventory.quantity_on_hand - Inventory.quantity_reserved)
                                <= Inventory.min_stock_level,
                            ),
                            1,
                        )
                    )
                ),
            )
            .join(Product, Product.id == Inventory.product_id)
            .group_by(Inventory.warehouse_id)
        ).all()
    }

    result = []
    for warehouse in db.scalars(select(Warehouse).order_by(Warehouse.name)).all():
        value, low = inv_rows.get(warehouse.id, (Decimal("0"), 0))
        hours = ship_hours.get(warehouse.id)
        result.append(
            {
                "warehouse_id": warehouse.id,
                "code": warehouse.code,
                "name": warehouse.name,
                "orders": orders_by_wh.get(warehouse.id, 0),
                "delivered_orders": delivered_by_wh.get(warehouse.id, 0),
                "units_shipped": int(units_by_wh.get(warehouse.id, 0) or 0),
                "revenue": float(revenue_by_wh.get(warehouse.id, 0) or 0),
                "avg_ship_hours": round(float(hours), 2) if hours is not None else None,
                "inventory_value": float(value or 0),
                "low_stock_count": low or 0,
            }
        )
    return result


def low_stock_report(db: Session, *, warehouse_id: int | None = None) -> list[dict]:
    return _low_stock_rows(db, warehouse_id=warehouse_id)


def recent_activity(db: Session, limit: int = 15) -> list[dict]:
    from app.models.audit import AuditLog

    entries = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)).all()
    return [
        {
            "id": entry.id,
            "action": entry.action,
            "entity_type": entry.entity_type,
            "entity_id": entry.entity_id,
            "user_email": entry.user_email,
            "details": entry.details,
            "created_at": entry.created_at,
        }
        for entry in entries
    ]
