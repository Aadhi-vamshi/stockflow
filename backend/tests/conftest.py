"""Shared pytest fixtures. Tests run against a dedicated PostgreSQL database."""

import os

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://stockflow:stockflow@localhost:55432/stockflow_test",
)
os.environ["ENVIRONMENT"] = "test"
os.environ["JWT_SECRET"] = "test-secret-key-for-stockflow-tests"
os.environ["ALLOW_DEMO_SEED"] = "false"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["CORS_ORIGINS"] = "http://localhost:5173"

from decimal import Decimal  # noqa: E402
from types import SimpleNamespace  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.constants import RoleName  # noqa: E402
from app.core.permissions import ROLE_DESCRIPTIONS, ROLE_PERMISSIONS  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.customer import Customer  # noqa: E402
from app.models.login_rate_limit import LoginRateLimit  # noqa: E402,F401
from app.models.product import Category, Product  # noqa: E402
from app.models.supplier import Supplier  # noqa: E402
from app.models.user import Role, User  # noqa: E402
from app.models.warehouse import Inventory, Warehouse  # noqa: E402
from app.services import inventory as inventory_service  # noqa: E402
from app.services.numbering import SEQUENCE_NAMES  # noqa: E402

TEST_PASSWORD = "Test@12345"


def _ensure_database() -> None:
    database = settings.database_url.rsplit("/", 1)[-1]
    admin_url = settings.database_url.rsplit("/", 1)[0] + "/postgres"
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as connection:
        exists = connection.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :name"), {"name": database}
        ).scalar()
        if not exists:
            connection.execute(text(f'CREATE DATABASE "{database}"'))
    admin_engine.dispose()


_ensure_database()
Base.metadata.create_all(bind=engine)
with engine.begin() as connection:
    for sequence in SEQUENCE_NAMES.values():
        connection.execute(text(f"CREATE SEQUENCE IF NOT EXISTS {sequence} START WITH 1"))


@pytest.fixture(autouse=True)
def clean_database():
    yield
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))
        # TRUNCATE ... RESTART IDENTITY only resets sequences owned by columns.
        # Document numbering uses standalone sequences, so reset them explicitly.
        for sequence in SEQUENCE_NAMES.values():
            connection.execute(text(f"ALTER SEQUENCE {sequence} RESTART WITH 1"))


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def base(db):
    roles = {}
    for role_name in RoleName:
        role = Role(
            name=role_name.value,
            description=ROLE_DESCRIPTIONS[role_name.value],
            permissions=sorted(ROLE_PERMISSIONS[role_name.value]),
        )
        db.add(role)
        roles[role_name.value] = role
    db.flush()

    users = {}
    for role_name in RoleName:
        user = User(
            email=f"{role_name.value.replace('_', '')}@test.dev",
            full_name=f"{role_name.value.replace('_', ' ').title()} User",
            hashed_password=hash_password(TEST_PASSWORD),
            role_id=roles[role_name.value].id,
            is_active=True,
        )
        db.add(user)
        users[role_name.value] = user
    db.flush()

    warehouse = Warehouse(
        code="HYD-01",
        name="Hyderabad Test Hub",
        address_line1="1 Test Street",
        city="Hyderabad",
        state="Telangana",
        postal_code="500032",
    )
    warehouse2 = Warehouse(
        code="BLR-01",
        name="Bangalore Test Hub",
        address_line1="2 Test Street",
        city="Bangalore",
        state="Karnataka",
        postal_code="560001",
    )
    category = Category(name="Electronics", description="Test category")
    db.add_all([warehouse, warehouse2, category])
    db.flush()

    product = Product(
        sku="SKU-001",
        name="Test Laptop",
        category_id=category.id,
        cost_price=Decimal("100.00"),
        selling_price=Decimal("150.00"),
    )
    product2 = Product(
        sku="SKU-002",
        name="Test Mouse",
        category_id=category.id,
        cost_price=Decimal("20.00"),
        selling_price=Decimal("35.00"),
    )
    customer = Customer(
        code="CUS-00001",
        name="Acme Retail",
        email="orders@acme.test",
        city="Hyderabad",
    )
    supplier = Supplier(
        code="SUP-00001",
        name="Acme Supply Co",
        email="sales@acmesupply.test",
    )
    db.add_all([product, product2, customer, supplier])
    db.flush()

    for sku_product, quantity in ((product, 5), (product2, 10)):
        inventory_service.adjust_stock(
            db,
            user=users[RoleName.ADMIN.value],
            product_id=sku_product.id,
            warehouse_id=warehouse.id,
            movement_type="initial_stock",
            quantity=quantity,
            reason="Test opening stock",
            min_stock_level=2,
        )
    db.commit()

    return SimpleNamespace(
        roles=roles,
        users=users,
        warehouse=warehouse,
        warehouse2=warehouse2,
        category=category,
        product=product,
        product2=product2,
        customer=customer,
        supplier=supplier,
    )


@pytest.fixture
def auth(client):
    def _login(email: str, password: str = TEST_PASSWORD) -> dict[str, str]:
        response = client.post("/api/auth/login", json={"email": email, "password": password})
        assert response.status_code == 200, response.text
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return _login


@pytest.fixture
def admin_headers(auth, base):
    return auth(base.users[RoleName.ADMIN.value].email)


def create_order(client, headers, base, quantity=2, product_id=None, **overrides):
    payload = {
        "customer_id": base.customer.id,
        "warehouse_id": base.warehouse.id,
        "items": [{"product_id": product_id or base.product.id, "quantity": quantity}],
        "notes": "test order",
    }
    payload.update(overrides)
    return client.post("/api/orders", headers=headers, json=payload)


def get_inventory(db, product_id, warehouse_id):
    return db.query(Inventory).filter_by(product_id=product_id, warehouse_id=warehouse_id).one()
