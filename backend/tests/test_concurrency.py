"""Concurrency proof: simultaneous orders for the last unit cannot oversell."""

import threading

from sqlalchemy import func, select

from app.core.constants import RoleName
from app.core.errors import AppError
from app.db.session import SessionLocal
from app.models.order import Order
from app.models.user import User
from app.models.warehouse import Inventory, InventoryMovement
from app.schemas.sales import OrderCreate, OrderItemCreate
from app.services import inventory as inventory_service
from app.services import orders as order_service


def _reserve_exactly_one_unit(db, base):
    admin = db.get(User, base.users[RoleName.ADMIN.value].id)
    inventory_service.adjust_stock(
        db,
        user=admin,
        product_id=base.product.id,
        warehouse_id=base.warehouse.id,
        movement_type="correction",
        quantity=-4,
        reason="Test setup: leave a single unit",
    )
    db.commit()
    assert (
        db.scalar(
            select(Inventory.quantity_on_hand).where(
                Inventory.product_id == base.product.id,
                Inventory.warehouse_id == base.warehouse.id,
            )
        )
        == 1
    )


def _run_concurrently(worker_a, worker_b):
    barrier = threading.Barrier(2)
    results: dict[str, object] = {}

    def wrap(name, worker):
        try:
            results[name] = worker(barrier)
        except Exception as exc:  # noqa: BLE001 - collected for assertions
            results[name] = exc

    threads = [
        threading.Thread(target=wrap, args=("a", worker_a)),
        threading.Thread(target=wrap, args=("b", worker_b)),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)
    return results


def test_two_simultaneous_orders_cannot_oversell_last_unit(base, db):
    _reserve_exactly_one_unit(db, base)
    customer_id = base.customer.id
    warehouse_id = base.warehouse.id
    product_id = base.product.id
    user_id = base.users[RoleName.ORDER_MANAGER.value].id

    def attempt(barrier):
        with SessionLocal() as session:
            user = session.get(User, user_id)
            assert user is not None
            payload = OrderCreate(
                customer_id=customer_id,
                warehouse_id=warehouse_id,
                items=[OrderItemCreate(product_id=product_id, quantity=1)],
            )
            barrier.wait(timeout=10)
            order, _ = order_service.create_order(session, user=user, payload=payload)
            session.commit()
            return order.id

    results = _run_concurrently(attempt, attempt)
    successes = [value for value in results.values() if isinstance(value, int)]
    failures = [value for value in results.values() if isinstance(value, AppError)]

    assert len(successes) == 1, results
    assert len(failures) == 1, results
    assert failures[0].code == "insufficient_stock"

    db.expire_all()
    assert db.scalar(select(func.count(Order.id))) == 1
    inventory = db.scalar(
        select(Inventory).where(
            Inventory.product_id == product_id, Inventory.warehouse_id == warehouse_id
        )
    )
    assert inventory is not None
    assert inventory.quantity_on_hand == 1
    assert inventory.quantity_reserved == 1
    assert inventory.quantity_on_hand - inventory.quantity_reserved == 0
    reservation_movements = db.scalar(
        select(func.count(InventoryMovement.id)).where(
            InventoryMovement.movement_type == "reservation",
            InventoryMovement.product_id == product_id,
        )
    )
    assert reservation_movements == 1


def test_concurrent_duplicate_idempotency_key_creates_one_order(base, db):
    _reserve_exactly_one_unit(db, base)
    customer_id = base.customer.id
    warehouse_id = base.warehouse.id
    product_id = base.product.id
    user_id = base.users[RoleName.ORDER_MANAGER.value].id

    def attempt(barrier):
        with SessionLocal() as session:
            user = session.get(User, user_id)
            assert user is not None
            payload = OrderCreate(
                customer_id=customer_id,
                warehouse_id=warehouse_id,
                items=[OrderItemCreate(product_id=product_id, quantity=1)],
            )
            barrier.wait(timeout=10)
            order, _ = order_service.create_order(
                session, user=user, payload=payload, idempotency_key="race-key-1"
            )
            session.commit()
            return order.id

    results = _run_concurrently(attempt, attempt)
    assert all(isinstance(value, int) for value in results.values()), results
    assert results["a"] == results["b"]

    db.expire_all()
    assert db.scalar(select(func.count(Order.id))) == 1
    inventory = db.scalar(
        select(Inventory).where(
            Inventory.product_id == product_id, Inventory.warehouse_id == warehouse_id
        )
    )
    assert inventory.quantity_reserved == 1
