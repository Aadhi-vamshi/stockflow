"""Inventory arithmetic, adjustments and ledger tests."""

from tests.conftest import get_inventory


def test_adjustment_updates_stock_and_ledger(client, admin_headers, base, db):
    response = client.post(
        "/api/inventory/adjust",
        headers=admin_headers,
        json={
            "product_id": base.product.id,
            "warehouse_id": base.warehouse.id,
            "movement_type": "stock_receipt",
            "quantity": 7,
            "reason": "Goods receipt note GRN-1",
            "min_stock_level": 6,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["quantity_on_hand"] == 12
    assert body["quantity_reserved"] == 0
    assert body["quantity_available"] == 12
    assert body["min_stock_level"] == 6

    inventory = get_inventory(db, base.product.id, base.warehouse.id)
    assert inventory.quantity_on_hand == 12

    movement = client.get(
        f"/api/movements?product_id={base.product.id}&movement_type=stock_receipt",
        headers=admin_headers,
    ).json()["items"][0]
    assert movement["quantity"] == 7
    assert movement["quantity_after"] == 12
    assert movement["reference_type"] == "adjustment"
    assert movement["reason"] == "Goods receipt note GRN-1"


def test_negative_adjustment_prevented(client, admin_headers, base):
    response = client.post(
        "/api/inventory/adjust",
        headers=admin_headers,
        json={
            "product_id": base.product.id,
            "warehouse_id": base.warehouse.id,
            "movement_type": "correction",
            "quantity": -99,
            "reason": "Invalid correction",
        },
    )
    assert response.status_code == 409
    assert response.json()["code"] == "negative_stock"


def test_adjustment_cannot_drop_below_reserved(client, admin_headers, base):
    from tests.conftest import create_order

    order = create_order(client, admin_headers, base, quantity=3)
    assert order.status_code == 201

    response = client.post(
        "/api/inventory/adjust",
        headers=admin_headers,
        json={
            "product_id": base.product.id,
            "warehouse_id": base.warehouse.id,
            "movement_type": "damage",
            "quantity": -3,
            "reason": "Drop damage",
        },
    )
    assert response.status_code == 409
    assert response.json()["code"] == "reserved_stock_conflict"


def test_damage_requires_negative_quantity(client, admin_headers, base):
    response = client.post(
        "/api/inventory/adjust",
        headers=admin_headers,
        json={
            "product_id": base.product.id,
            "warehouse_id": base.warehouse.id,
            "movement_type": "damage",
            "quantity": 2,
            "reason": "Wrong direction",
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_manual_reservation_type_is_rejected(client, admin_headers, base):
    response = client.post(
        "/api/inventory/adjust",
        headers=admin_headers,
        json={
            "product_id": base.product.id,
            "warehouse_id": base.warehouse.id,
            "movement_type": "reservation",
            "quantity": 1,
            "reason": "Attempt to forge reservation",
        },
    )
    assert response.status_code == 422


def test_movement_ledger_has_no_mutation_endpoints(client, admin_headers, base, db):
    movement = db.query(
        __import__("app.models.warehouse", fromlist=["InventoryMovement"]).InventoryMovement
    ).first()
    for method in ("put", "patch", "delete"):
        response = getattr(client, method)(f"/api/movements/{movement.id}", headers=admin_headers)
        assert response.status_code in (404, 405)
