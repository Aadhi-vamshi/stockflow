"""Purchase order lifecycle and receiving tests."""

from datetime import date

from app.core.constants import RoleName
from tests.conftest import get_inventory


def _po_payload(base, quantity=10, unit_cost=90):
    return {
        "supplier_id": base.supplier.id,
        "warehouse_id": base.warehouse.id,
        "order_date": date.today().isoformat(),
        "expected_date": date.today().isoformat(),
        "notes": "Test replenishment",
        "items": [
            {"product_id": base.product.id, "quantity_ordered": quantity, "unit_cost": unit_cost}
        ],
    }


def test_purchase_order_lifecycle_with_partial_receiving(client, auth, base, db):
    headers = auth(base.users[RoleName.PROCUREMENT_MANAGER.value].email)
    created = client.post("/api/purchase-orders", headers=headers, json=_po_payload(base, 10))
    assert created.status_code == 201, created.text
    po = created.json()
    assert po["status"] == "draft"
    assert po["subtotal"] == 900.0
    assert po["tax_amount"] == 162.0
    assert po["total_amount"] == 1062.0
    item_id = po["items"][0]["id"]

    assert (
        client.post(f"/api/purchase-orders/{po['id']}/approve", headers=headers).status_code == 409
    )
    submitted = client.post(f"/api/purchase-orders/{po['id']}/submit", headers=headers)
    assert submitted.json()["status"] == "pending_approval"
    approved = client.post(f"/api/purchase-orders/{po['id']}/approve", headers=headers)
    assert approved.json()["status"] == "approved"

    partial = client.post(
        f"/api/purchase-orders/{po['id']}/receive",
        headers=headers,
        json={"items": [{"item_id": item_id, "quantity": 4}]},
    )
    assert partial.status_code == 200, partial.text
    assert partial.json()["status"] == "partially_received"
    assert partial.json()["items"][0]["quantity_received"] == 4
    assert get_inventory(db, base.product.id, base.warehouse.id).quantity_on_hand == 9

    over = client.post(
        f"/api/purchase-orders/{po['id']}/receive",
        headers=headers,
        json={"items": [{"item_id": item_id, "quantity": 7}]},
    )
    assert over.status_code == 422
    assert get_inventory(db, base.product.id, base.warehouse.id).quantity_on_hand == 9

    balance = client.post(
        f"/api/purchase-orders/{po['id']}/receive",
        headers=headers,
        json={"items": [{"item_id": item_id, "quantity": 6}]},
    )
    assert balance.status_code == 200
    assert balance.json()["status"] == "received"
    assert get_inventory(db, base.product.id, base.warehouse.id).quantity_on_hand == 15

    duplicate = client.post(
        f"/api/purchase-orders/{po['id']}/receive",
        headers=headers,
        json={"items": [{"item_id": item_id, "quantity": 1}]},
    )
    assert duplicate.status_code == 409

    movement = client.get(
        f"/api/movements?product_id={base.product.id}&movement_type=stock_receipt",
        headers=headers,
    ).json()
    assert movement["total"] == 2
    assert sum(item["quantity"] for item in movement["items"]) == 10


def test_purchase_order_requires_approval_before_receiving(client, auth, base):
    headers = auth(base.users[RoleName.PROCUREMENT_MANAGER.value].email)
    po = client.post("/api/purchase-orders", headers=headers, json=_po_payload(base)).json()
    response = client.post(
        f"/api/purchase-orders/{po['id']}/receive",
        headers=headers,
        json={"items": [{"item_id": po["items"][0]["id"], "quantity": 1}]},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "invalid_transition"


def test_draft_purchase_order_can_be_edited(client, auth, base):
    headers = auth(base.users[RoleName.PROCUREMENT_MANAGER.value].email)
    po = client.post("/api/purchase-orders", headers=headers, json=_po_payload(base, 5)).json()
    updated = client.patch(
        f"/api/purchase-orders/{po['id']}",
        headers=headers,
        json={
            "notes": "Updated terms",
            "items": [{"product_id": base.product.id, "quantity_ordered": 8, "unit_cost": 88}],
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["notes"] == "Updated terms"
    assert updated.json()["items"][0]["quantity_ordered"] == 8
    assert updated.json()["subtotal"] == 704.0


def test_purchase_order_update_rejects_duplicate_products(client, auth, base):
    headers = auth(base.users[RoleName.PROCUREMENT_MANAGER.value].email)
    po = client.post("/api/purchase-orders", headers=headers, json=_po_payload(base)).json()
    response = client.patch(
        f"/api/purchase-orders/{po['id']}",
        headers=headers,
        json={
            "items": [
                {"product_id": base.product.id, "quantity_ordered": 2, "unit_cost": 90},
                {"product_id": base.product.id, "quantity_ordered": 3, "unit_cost": 90},
            ]
        },
    )
    assert response.status_code == 422


def test_warehouse_staff_cannot_create_purchase_orders(client, auth, base):
    headers = auth(base.users[RoleName.WAREHOUSE_STAFF.value].email)
    response = client.post("/api/purchase-orders", headers=headers, json=_po_payload(base))
    assert response.status_code == 403
