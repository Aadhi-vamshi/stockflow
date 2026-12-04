"""Authentication and role-based authorization tests."""

from sqlalchemy import select

from app.core.constants import RoleName
from app.models.login_rate_limit import LoginRateLimit
from tests.conftest import TEST_PASSWORD


def test_login_success_returns_user_and_token(client, base):
    response = client.post(
        "/api/auth/login",
        json={"email": base.users[RoleName.ADMIN.value].email, "password": TEST_PASSWORD},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["role"]["name"] == "admin"
    assert "password" not in response.text.lower() and "hashed" not in response.text.lower()


def test_login_wrong_password(client, base):
    response = client.post(
        "/api/auth/login",
        json={"email": base.users[RoleName.ADMIN.value].email, "password": "wrong-password"},
    )
    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_protected_endpoint_requires_token(client):
    assert client.get("/api/products").status_code == 401


def test_me_and_profile_update(client, admin_headers):
    response = client.get("/api/auth/me", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["role"]["name"] == "admin"

    updated = client.patch(
        "/api/auth/profile", headers=admin_headers, json={"full_name": "Renamed Admin"}
    )
    assert updated.status_code == 200
    assert updated.json()["full_name"] == "Renamed Admin"


def test_change_password_flow(client, auth, base):
    email = base.users[RoleName.ORDER_MANAGER.value].email
    headers = auth(email)
    response = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": TEST_PASSWORD, "new_password": "NewPass@2026"},
    )
    assert response.status_code == 200
    # The token issued before the change must stop working immediately.
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert (
        client.post("/api/auth/login", json={"email": email, "password": TEST_PASSWORD}).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login", json={"email": email, "password": "NewPass@2026"}
        ).status_code
        == 200
    )


def test_admin_password_reset_invalidates_existing_tokens(client, auth, admin_headers, base):
    user = base.users[RoleName.ORDER_MANAGER.value]
    user_headers = auth(user.email)
    assert client.get("/api/auth/me", headers=user_headers).status_code == 200

    reset = client.patch(
        f"/api/users/{user.id}",
        headers=admin_headers,
        json={"password": "ResetPass@2026"},
    )
    assert reset.status_code == 200
    assert client.get("/api/auth/me", headers=user_headers).status_code == 401
    assert (
        client.post(
            "/api/auth/login", json={"email": user.email, "password": "ResetPass@2026"}
        ).status_code
        == 200
    )


def test_role_permission_enforced_server_side(client, auth, base):
    warehouse_headers = auth(base.users[RoleName.WAREHOUSE_STAFF.value].email)
    for method, path, payload in (
        (
            "post",
            "/api/products",
            {
                "sku": "X-1",
                "name": "Nope",
                "category_id": base.category.id,
                "cost_price": 1,
                "selling_price": 2,
            },
        ),
        (
            "post",
            "/api/users",
            {
                "email": "x@y.dev",
                "full_name": "X Y",
                "password": "Password1",
                "role_id": base.roles[RoleName.ADMIN.value].id,
            },
        ),
        ("get", "/api/suppliers", None),
    ):
        response = (
            getattr(client, method)(path, headers=warehouse_headers, json=payload)
            if payload
            else getattr(client, method)(path, headers=warehouse_headers)
        )
        assert response.status_code == 403, path

    procurement_headers = auth(base.users[RoleName.PROCUREMENT_MANAGER.value].email)
    assert (
        client.get("/api/reports/inventory-valuation", headers=procurement_headers).status_code
        == 200
    )
    assert (
        client.post(
            "/api/orders",
            headers=procurement_headers,
            json={
                "customer_id": base.customer.id,
                "warehouse_id": base.warehouse.id,
                "items": [{"product_id": base.product.id, "quantity": 1}],
            },
        ).status_code
        == 403
    )


def test_admin_can_create_user_and_deactivate(client, admin_headers, base):
    created = client.post(
        "/api/users",
        headers=admin_headers,
        json={
            "email": "new.staff@test.dev",
            "full_name": "New Staff",
            "password": "Password@123",
            "role_id": base.roles[RoleName.WAREHOUSE_STAFF.value].id,
        },
    )
    assert created.status_code == 201
    user_id = created.json()["id"]
    deactivated = client.delete(f"/api/users/{user_id}", headers=admin_headers)
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False
    assert (
        client.post(
            "/api/auth/login", json={"email": "new.staff@test.dev", "password": "Password@123"}
        ).status_code
        == 401
    )


def test_login_rate_limit_returns_429_after_five_failures(client, base):
    email = base.users[RoleName.ADMIN.value].email

    for attempt in range(4):
        response = client.post(
            "/api/auth/login",
            json={"email": email, "password": "wrong-password"},
        )
        assert response.status_code == 401, f"Attempt {attempt + 1}: {response.text}"

    blocked = client.post(
        "/api/auth/login",
        json={"email": email, "password": "wrong-password"},
    )
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0
    assert blocked.json()["code"] == "rate_limited"


def test_successful_login_clears_email_ip_bucket_only(client, base, db):
    email = base.users[RoleName.ADMIN.value].email

    for _ in range(4):
        response = client.post(
            "/api/auth/login",
            json={"email": email, "password": "wrong-password"},
        )
        assert response.status_code == 401

    success = client.post(
        "/api/auth/login",
        json={"email": email, "password": TEST_PASSWORD},
    )
    assert success.status_code == 200

    email_bucket = db.scalar(select(LoginRateLimit).where(LoginRateLimit.bucket_type == "email_ip"))
    ip_bucket = db.scalar(select(LoginRateLimit).where(LoginRateLimit.bucket_type == "ip"))
    assert email_bucket is None
    assert ip_bucket is not None
    assert ip_bucket.attempts == 4

    retry = client.post(
        "/api/auth/login",
        json={"email": email, "password": "wrong-password"},
    )
    assert retry.status_code == 401


def test_unknown_email_uses_generic_login_error(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "missing-user@test.dev", "password": "wrong-password"},
    )
    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_inactive_account_uses_generic_login_error(client, base, db):
    user = base.users[RoleName.ADMIN.value]
    user.is_active = False
    db.commit()

    response = client.post(
        "/api/auth/login",
        json={"email": user.email, "password": TEST_PASSWORD},
    )
    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"
