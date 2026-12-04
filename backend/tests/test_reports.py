"""Dashboard and reporting tests backed by real data."""

from datetime import date, timedelta

from app.api.routes.reports import _csv_cell
from tests.conftest import create_order


def test_csv_cells_neutralise_spreadsheet_formulas():
    assert _csv_cell('=HYPERLINK("http://evil")') == '\'=HYPERLINK("http://evil")'
    assert _csv_cell("+SUM(A1)") == "'+SUM(A1)"
    assert _csv_cell("-42") == "'-42"
    assert _csv_cell("@cmd") == "'@cmd"
    assert _csv_cell(42) == 42
    assert _csv_cell(None) is None


def test_dashboard_reflects_live_inventory_and_orders(client, admin_headers, base):
    order = create_order(client, admin_headers, base, quantity=2)
    assert order.status_code == 201

    data = client.get("/api/dashboard", headers=admin_headers).json()
    summary = data["summary"]
    assert summary["total_products"] == 2
    assert summary["active_warehouses"] >= 1
    assert summary["units_on_hand"] == 15
    assert summary["units_reserved"] == 2
    assert summary["units_available"] == 13
    assert summary["inventory_value"] == 700.0
    assert summary["pending_orders"] == 1
    assert summary["orders_today"] == 1
    assert summary["low_stock_count"] == 0
    assert data["status_breakdown"][0]["status"] == "pending"
    assert len(data["order_trend"]) == 14
    assert data["recent_orders"][0]["order_number"] == order.json()["order_number"]
    assert (
        any(row["sku"] == "SKU-001" for row in data["top_products"]) or data["top_products"] == []
    )


def test_inventory_valuation_report(client, admin_headers, base):
    report = client.get("/api/reports/inventory-valuation", headers=admin_headers)
    assert report.status_code == 200
    body = report.json()
    assert body["total_units"] == 15
    assert body["total_cost_value"] == 700.0
    assert body["total_retail_value"] == 1100.0
    assert body["potential_margin"] == 400.0
    assert len(body["rows"]) == 2

    filtered = client.get(
        "/api/reports/inventory-valuation?search=SKU-002", headers=admin_headers
    ).json()
    assert len(filtered["rows"]) == 1
    assert filtered["rows"][0]["sku"] == "SKU-002"


def test_low_stock_and_stock_by_warehouse_reports(client, admin_headers, base):
    low = client.get("/api/reports/low-stock", headers=admin_headers)
    assert low.status_code == 200
    assert low.json() == []

    by_warehouse = client.get("/api/reports/stock-by-warehouse", headers=admin_headers).json()
    hyd = next(row for row in by_warehouse if row["code"] == "HYD-01")
    assert hyd["sku_count"] == 2
    assert hyd["units_on_hand"] == 15


def test_order_volume_and_best_sellers(client, admin_headers, base):
    assert create_order(client, admin_headers, base, quantity=3).status_code == 201
    today = date.today()

    volume = client.get(
        f"/api/reports/order-volume?start={today - timedelta(days=2)}&end={today}",
        headers=admin_headers,
    )
    assert volume.status_code == 200
    assert sum(row["orders"] for row in volume.json()) == 1

    sellers = client.get(
        f"/api/reports/best-sellers?start={today - timedelta(days=2)}&end={today}",
        headers=admin_headers,
    ).json()
    assert sellers[0]["sku"] == "SKU-001"
    assert sellers[0]["units_sold"] == 3
    assert sellers[0]["revenue"] == 450.0


def test_fulfillment_performance_report(client, admin_headers, base):
    report = client.get("/api/reports/fulfillment-performance", headers=admin_headers)
    assert report.status_code == 200
    body = report.json()
    assert body["total_orders"] == 0
    assert body["cancelled_rate"] == 0.0
    assert len(body["status_counts"]) == 7


def test_csv_exports(client, admin_headers, base):
    response = client.get("/api/reports/export/inventory-valuation.csv", headers=admin_headers)
    assert response.status_code == 200
    assert "text/csv" in response.headers["content-type"]
    assert "attachment; filename=" in response.headers["content-disposition"]
    lines = response.text.strip().splitlines()
    assert lines[0].startswith("SKU,Product,Category")
    assert len(lines) == 3

    low = client.get("/api/reports/export/low-stock.csv", headers=admin_headers)
    assert low.status_code == 200


def test_purchase_history_export_honours_status_filter(client, admin_headers, base):
    payload = {
        "supplier_id": base.supplier.id,
        "warehouse_id": base.warehouse.id,
        "order_date": date.today().isoformat(),
        "expected_date": date.today().isoformat(),
        "items": [
            {"product_id": base.product.id, "quantity_ordered": 5, "unit_cost": 90},
        ],
    }
    created = client.post("/api/purchase-orders", headers=admin_headers, json=payload)
    assert created.status_code == 201, created.text

    draft = client.get(
        "/api/reports/export/purchase-history.csv?status=draft", headers=admin_headers
    )
    assert draft.status_code == 200
    assert len(draft.text.strip().splitlines()) == 2

    received = client.get(
        "/api/reports/export/purchase-history.csv?status=received", headers=admin_headers
    )
    assert received.status_code == 200
    assert len(received.text.strip().splitlines()) == 1


def test_invalid_report_date_range(client, admin_headers):
    response = client.get(
        "/api/reports/order-volume?start=2026-01-10&end=2026-01-01", headers=admin_headers
    )
    assert response.status_code == 422
