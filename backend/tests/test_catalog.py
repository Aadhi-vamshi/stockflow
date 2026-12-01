"""Catalogue and warehouse tests."""


def _product_payload(base, sku="SKU-NEW", **overrides):
    payload = {
        "sku": sku,
        "name": "New Product",
        "description": "A product",
        "category_id": base.category.id,
        "cost_price": 50,
        "selling_price": 80,
        "unit": "unit",
    }
    payload.update(overrides)
    return payload


def test_create_product_and_duplicate_sku(client, admin_headers, base):
    created = client.post("/api/products", headers=admin_headers, json=_product_payload(base))
    assert created.status_code == 201, created.text
    assert created.json()["sku"] == "SKU-NEW"

    duplicate = client.post(
        "/api/products", headers=admin_headers, json=_product_payload(base, sku="sku-new")
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "duplicate_sku"


def test_product_update_archive_restore(client, admin_headers, base):
    updated = client.patch(
        f"/api/products/{base.product.id}",
        headers=admin_headers,
        json={"name": "Renamed Laptop", "selling_price": 175},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed Laptop"
    assert updated.json()["selling_price"] == 175.0

    archived = client.post(f"/api/products/{base.product.id}/archive", headers=admin_headers)
    assert archived.json()["is_archived"] is True
    listing = client.get("/api/products?status=archived", headers=admin_headers).json()
    assert any(item["id"] == base.product.id for item in listing["items"])

    restored = client.post(f"/api/products/{base.product.id}/restore", headers=admin_headers)
    assert restored.json()["is_archived"] is False


def test_product_detail_includes_stock_levels(client, admin_headers, base):
    detail = client.get(f"/api/products/{base.product.id}", headers=admin_headers)
    assert detail.status_code == 200
    body = detail.json()
    assert body["total_on_hand"] == 5
    assert body["total_available"] == 5
    assert len(body["stock_levels"]) == 1
    assert body["stock_levels"][0]["warehouse"]["code"] == "HYD-01"


def test_warehouse_creation_and_deactivation_guard(client, admin_headers, base):
    created = client.post(
        "/api/warehouses",
        headers=admin_headers,
        json={
            "code": "MUM-01",
            "name": "Mumbai Hub",
            "address_line1": "3 Warehouse Road",
            "city": "Mumbai",
            "state": "Maharashtra",
            "postal_code": "400001",
            "contact_name": "Test Contact",
            "phone": "+91 22 1234 5678",
            "email": "mum@test.dev",
        },
    )
    assert created.status_code == 201, created.text

    blocked = client.patch(
        f"/api/warehouses/{base.warehouse.id}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "warehouse_has_stock"

    ok = client.patch(
        f"/api/warehouses/{created.json()['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert ok.status_code == 200
    assert ok.json()["is_active"] is False


def test_category_crud_and_delete_guard(client, admin_headers, base):
    created = client.post(
        "/api/categories",
        headers=admin_headers,
        json={"name": "Networking", "description": "Routers"},
    )
    assert created.status_code == 201
    category_id = created.json()["id"]

    deleted = client.delete(f"/api/categories/{category_id}", headers=admin_headers)
    assert deleted.status_code == 200

    in_use = client.delete(f"/api/categories/{base.category.id}", headers=admin_headers)
    assert in_use.status_code == 409
    assert in_use.json()["code"] == "category_in_use"


def test_low_stock_filter(client, admin_headers, base):
    response = client.get("/api/products?low_stock=true", headers=admin_headers)
    assert response.status_code == 200
    # Opening stock is 5/10 with a minimum of 2, so nothing is low yet.
    assert response.json()["total"] == 0

    adjust = client.post(
        "/api/inventory/adjust",
        headers=admin_headers,
        json={
            "product_id": base.product.id,
            "warehouse_id": base.warehouse.id,
            "movement_type": "damage",
            "quantity": -4,
            "reason": "Water damage",
        },
    )
    assert adjust.status_code == 200
    low = client.get("/api/products?low_stock=true", headers=admin_headers).json()
    assert low["total"] == 1
    assert low["items"][0]["sku"] == "SKU-001"
