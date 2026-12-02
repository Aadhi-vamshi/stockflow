"""Picking, packing, shipping and delivery tests."""

from tests.conftest import create_order, get_inventory


def _advance_to_confirmed(client, headers, order_id):
    response = client.post(
        f"/api/orders/{order_id}/status", headers=headers, json={"status": "confirmed"}
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_full_fulfillment_flow_updates_stock_and_ledger(client, admin_headers, base, db):
    order = create_order(client, admin_headers, base, quantity=2).json()
    order_id = order["id"]
    _advance_to_confirmed(client, admin_headers, order_id)
    item_id = order["items"][0]["id"]

    partial = client.post(
        f"/api/fulfillment/orders/{order_id}/pick",
        headers=admin_headers,
        json={"items": [{"order_item_id": item_id, "picked_quantity": 1}]},
    )
    assert partial.status_code == 200
    assert partial.json()["status"] == "picking"

    early_pack = client.post(f"/api/fulfillment/orders/{order_id}/pack", headers=admin_headers)
    assert early_pack.status_code == 409
    assert early_pack.json()["code"] == "incomplete_picking"

    complete = client.post(
        f"/api/fulfillment/orders/{order_id}/pick",
        headers=admin_headers,
        json={"items": [{"order_item_id": item_id, "picked_quantity": 2}], "complete": True},
    )
    assert complete.status_code == 200
    assert complete.json()["status"] == "packed"

    shipped = client.post(
        f"/api/fulfillment/orders/{order_id}/ship",
        headers=admin_headers,
        json={"carrier": "Blue Dart", "tracking_number": "TRK-123"},
    )
    assert shipped.status_code == 200, shipped.text
    body = shipped.json()
    assert body["status"] == "shipped"
    assert body["shipment"]["carrier"] == "Blue Dart"
    assert body["shipment"]["status"] == "in_transit"

    inventory = get_inventory(db, base.product.id, base.warehouse.id)
    assert inventory.quantity_on_hand == 3
    assert inventory.quantity_reserved == 0

    movement = client.get(
        f"/api/movements?product_id={base.product.id}&movement_type=shipment",
        headers=admin_headers,
    ).json()["items"][0]
    assert movement["quantity"] == -2
    assert movement["reserved_delta"] == -2
    assert movement["quantity_after"] == 3

    duplicate_ship = client.post(
        f"/api/fulfillment/orders/{order_id}/ship",
        headers=admin_headers,
        json={"carrier": "Delhivery"},
    )
    assert duplicate_ship.status_code == 409

    delivered = client.post(
        f"/api/fulfillment/orders/{order_id}/deliver",
        headers=admin_headers,
        json={"notes": "Left at reception"},
    )
    assert delivered.status_code == 200
    assert delivered.json()["status"] == "delivered"
    assert delivered.json()["shipment"]["status"] == "delivered"

    repeat = client.post(
        f"/api/fulfillment/orders/{order_id}/deliver", headers=admin_headers, json={}
    )
    assert repeat.status_code == 409


def test_cannot_cancel_shipped_order(client, admin_headers, base):
    order = create_order(client, admin_headers, base, quantity=1).json()
    order_id = order["id"]
    _advance_to_confirmed(client, admin_headers, order_id)
    client.post(
        f"/api/fulfillment/orders/{order_id}/pick",
        headers=admin_headers,
        json={
            "items": [{"order_item_id": order["items"][0]["id"], "picked_quantity": 1}],
            "complete": True,
        },
    )
    shipped = client.post(
        f"/api/fulfillment/orders/{order_id}/ship",
        headers=admin_headers,
        json={"carrier": "DTDC"},
    )
    assert shipped.status_code == 200

    cancel = client.post(
        f"/api/orders/{order_id}/cancel",
        headers=admin_headers,
        json={"reason": "Too late"},
    )
    assert cancel.status_code == 409
    assert cancel.json()["code"] == "invalid_transition"


def test_fulfillment_queue_and_summary(client, admin_headers, base):
    order = create_order(client, admin_headers, base, quantity=1).json()
    _advance_to_confirmed(client, admin_headers, order["id"])
    queue = client.get("/api/fulfillment/queue?stage=ready", headers=admin_headers)
    assert queue.status_code == 200
    assert queue.json()["total"] == 1
    summary = client.get("/api/fulfillment/summary", headers=admin_headers).json()
    assert summary["ready_to_pick"] == 1
    assert "Blue Dart" in summary["carriers"]


def test_pick_quantity_cannot_exceed_ordered(client, admin_headers, base):
    order = create_order(client, admin_headers, base, quantity=1).json()
    _advance_to_confirmed(client, admin_headers, order["id"])
    response = client.post(
        f"/api/fulfillment/orders/{order['id']}/pick",
        headers=admin_headers,
        json={"items": [{"order_item_id": order["items"][0]["id"], "picked_quantity": 5}]},
    )
    assert response.status_code == 422


def test_pick_request_rejects_duplicate_order_item_ids():
    from pydantic import ValidationError

    from app.schemas.sales import PickRequest

    try:
        PickRequest(
            items=[
                {"order_item_id": 1, "picked_quantity": 2},
                {"order_item_id": 1, "picked_quantity": 4},
            ]
        )
    except ValidationError:
        return
    raise AssertionError("Duplicate order item IDs should be rejected")
