"""Stock transfer lifecycle tests."""

from app.core.constants import RoleName
from tests.conftest import get_inventory


def _payload(base, quantity=3, product_id=None):
    return {
        "source_warehouse_id": base.warehouse.id,
        "destination_warehouse_id": base.warehouse2.id,
        "notes": "Rebalance",
        "items": [{"product_id": product_id or base.product2.id, "quantity": quantity}],
    }


def test_transfer_flow_conserves_stock_and_never_double_counts(client, admin_headers, base, db):
    created = client.post("/api/transfers", headers=admin_headers, json=_payload(base, 4))
    assert created.status_code == 201, created.text
    transfer = created.json()
    assert transfer["status"] == "requested"
    assert transfer["total_units"] == 4
    transfer_id = transfer["id"]

    approved = client.post(f"/api/transfers/{transfer_id}/approve", headers=admin_headers)
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    source = get_inventory(db, base.product2.id, base.warehouse.id)
    assert source.quantity_on_hand == 10
    assert source.quantity_reserved == 4
    assert source.quantity_on_hand - source.quantity_reserved == 6

    dispatched = client.post(f"/api/transfers/{transfer_id}/dispatch", headers=admin_headers)
    assert dispatched.status_code == 200
    assert dispatched.json()["status"] == "in_transit"
    db.refresh(source)
    assert source.quantity_on_hand == 6
    assert source.quantity_reserved == 0
    # In-transit stock is not counted at either warehouse yet.
    from app.models.warehouse import Inventory

    assert (
        db.query(Inventory)
        .filter_by(product_id=base.product2.id, warehouse_id=base.warehouse2.id)
        .first()
        is None
    )

    received = client.post(f"/api/transfers/{transfer_id}/receive", headers=admin_headers)
    assert received.status_code == 200
    assert received.json()["status"] == "received"
    destination = get_inventory(db, base.product2.id, base.warehouse2.id)
    assert destination.quantity_on_hand == 4

    movement_types = [
        item["movement_type"]
        for item in client.get(
            f"/api/movements?product_id={base.product2.id}&page_size=50",
            headers=admin_headers,
        ).json()["items"]
        if item["reference_type"] == "stock_transfer"
    ]
    assert set(movement_types) == {
        "reservation",
        "transfer_dispatch",
        "transfer_receipt",
    }

    repeated = client.post(f"/api/transfers/{transfer_id}/receive", headers=admin_headers)
    assert repeated.status_code == 409
    destination = get_inventory(db, base.product2.id, base.warehouse2.id)
    assert destination.quantity_on_hand == 4


def test_transfer_cancel_releases_reservation(client, admin_headers, base, db):
    transfer = client.post("/api/transfers", headers=admin_headers, json=_payload(base, 2)).json()
    client.post(f"/api/transfers/{transfer['id']}/approve", headers=admin_headers)
    reserved = get_inventory(db, base.product2.id, base.warehouse.id).quantity_reserved
    assert reserved == 2

    cancelled = client.post(
        f"/api/transfers/{transfer['id']}/cancel",
        headers=admin_headers,
        json={"reason": "Destination not ready"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert get_inventory(db, base.product2.id, base.warehouse.id).quantity_reserved == 0


def test_transfer_insufficient_source_stock(client, admin_headers, base, db):
    response = client.post("/api/transfers", headers=admin_headers, json=_payload(base, 100))
    assert response.status_code == 201
    transfer_id = response.json()["id"]
    approved = client.post(f"/api/transfers/{transfer_id}/approve", headers=admin_headers)
    assert approved.status_code == 409
    assert approved.json()["code"] == "insufficient_stock"
    assert get_inventory(db, base.product2.id, base.warehouse.id).quantity_reserved == 0


def test_transfer_rejects_same_warehouse(client, admin_headers, base):
    payload = _payload(base, 1)
    payload["destination_warehouse_id"] = base.warehouse.id
    response = client.post("/api/transfers", headers=admin_headers, json=payload)
    assert response.status_code == 422


def test_warehouse_staff_can_handle_transfers(client, auth, base):
    headers = auth(base.users[RoleName.WAREHOUSE_STAFF.value].email)
    response = client.post("/api/transfers", headers=headers, json=_payload(base, 1))
    assert response.status_code == 201
