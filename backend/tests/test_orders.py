"""Order creation, idempotency, cancellation and state machine tests."""

from app.models.order import Order
from tests.conftest import create_order, get_inventory


def test_create_order_reserves_inventory_and_calculates_totals(client, admin_headers, base, db):
    response = create_order(client, admin_headers, base, quantity=2)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "pending"
    assert body["subtotal"] == 300.0
    assert body["tax_amount"] == 54.0
    assert body["total_amount"] == 354.0
    assert body["order_number"].startswith("SO-")

    inventory = get_inventory(db, base.product.id, base.warehouse.id)
    assert inventory.quantity_on_hand == 5
    assert inventory.quantity_reserved == 2

    movement = client.get(
        f"/api/movements?product_id={base.product.id}&movement_type=reservation",
        headers=admin_headers,
    ).json()["items"][0]
    assert movement["reserved_delta"] == 2
    assert movement["quantity"] == 0
    assert movement["reference_type"] == "order"
    assert movement["reference_number"] == body["order_number"]


def test_idempotency_key_replays_instead_of_double_reserving(client, admin_headers, base, db):
    headers = {**admin_headers, "X-Idempotency-Key": "checkout-attempt-1"}
    first = create_order(client, headers, base, quantity=2)
    second = create_order(client, headers, base, quantity=2)
    assert first.status_code == 201
    assert second.status_code == 200
    assert second.headers.get("X-Idempotent-Replay") == "true"
    assert second.json()["id"] == first.json()["id"]
    assert db.query(Order).count() == 1
    assert get_inventory(db, base.product.id, base.warehouse.id).quantity_reserved == 2


def test_insufficient_stock_rolls_back_order(client, admin_headers, base, db):
    response = create_order(client, admin_headers, base, quantity=6)
    assert response.status_code == 409
    assert response.json()["code"] == "insufficient_stock"
    assert db.query(Order).count() == 0
    inventory = get_inventory(db, base.product.id, base.warehouse.id)
    assert inventory.quantity_on_hand == 5
    assert inventory.quantity_reserved == 0
    movement_count = client.get(
        f"/api/movements?product_id={base.product.id}&movement_type=reservation",
        headers=admin_headers,
    ).json()["total"]
    assert movement_count == 0


def test_cancel_releases_reservation_exactly_once(client, admin_headers, base, db):
    created = create_order(client, admin_headers, base, quantity=2).json()
    cancelled = client.post(
        f"/api/orders/{created['id']}/cancel",
        headers=admin_headers,
        json={"reason": "Customer requested cancellation"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert get_inventory(db, base.product.id, base.warehouse.id).quantity_reserved == 0

    repeated = client.post(
        f"/api/orders/{created['id']}/cancel",
        headers=admin_headers,
        json={"reason": "Duplicate attempt"},
    )
    assert repeated.status_code == 409
    assert repeated.json()["code"] == "invalid_transition"
    assert get_inventory(db, base.product.id, base.warehouse.id).quantity_reserved == 0


def test_status_machine_enforced(client, admin_headers, base):
    created = create_order(client, admin_headers, base, quantity=1).json()
    order_id = created["id"]

    invalid = client.post(
        f"/api/orders/{order_id}/status", headers=admin_headers, json={"status": "shipped"}
    )
    assert invalid.status_code == 422

    packed_too_early = client.post(
        f"/api/orders/{order_id}/status", headers=admin_headers, json={"status": "packed"}
    )
    assert packed_too_early.status_code == 409

    confirmed = client.post(
        f"/api/orders/{order_id}/status", headers=admin_headers, json={"status": "confirmed"}
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["confirmed_at"] is not None

    picked = client.post(
        f"/api/fulfillment/orders/{order_id}/pick",
        headers=admin_headers,
        json={
            "items": [{"order_item_id": created["items"][0]["id"], "picked_quantity": 1}],
            "complete": True,
        },
    )
    assert picked.status_code == 200
    assert picked.json()["status"] == "packed"

    delivered_too_early = client.post(
        f"/api/orders/{order_id}/status", headers=admin_headers, json={"status": "delivered"}
    )
    assert delivered_too_early.status_code == 409
    assert delivered_too_early.json()["code"] == "invalid_transition"


def test_order_filters_and_detail(client, admin_headers, base):
    created = create_order(client, admin_headers, base, quantity=1).json()
    listing = client.get("/api/orders?status=pending", headers=admin_headers).json()
    assert listing["total"] == 1
    assert listing["items"][0]["order_number"] == created["order_number"]

    detail = client.get(f"/api/orders/{created['id']}", headers=admin_headers)
    assert detail.status_code == 200
    assert detail.json()["items"][0]["quantity"] == 1
    assert detail.json()["customer"]["name"] == "Acme Retail"
