"""Customer management."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select

from app.core.constants import OrderStatus
from app.core.deps import DbSession, require_permission
from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import paginate
from app.models.customer import Customer
from app.models.order import Order
from app.models.user import User
from app.schemas.common import Page, page_response
from app.schemas.sales import CustomerCreate, CustomerResponse, CustomerUpdate
from app.services.audit import record_audit
from app.services.numbering import next_number

router = APIRouter(prefix="/customers", tags=["Customers"])

ReadCustomers = Annotated[User, Depends(require_permission("customers:read"))]
WriteCustomers = Annotated[User, Depends(require_permission("customers:write"))]


def _stats(db: DbSession, customer_ids: list[int]) -> dict[int, tuple[int, float]]:
    if not customer_ids:
        return {}
    rows = db.execute(
        select(
            Order.customer_id,
            func.count(Order.id),
            func.coalesce(
                func.sum(func.coalesce(Order.total_amount, 0)),
                0,
            ),
        )
        .where(
            Order.customer_id.in_(customer_ids),
            Order.status != OrderStatus.CANCELLED.value,
        )
        .group_by(Order.customer_id)
    ).all()
    return {row[0]: (row[1], float(row[2] or 0)) for row in rows}


@router.get("", response_model=Page[CustomerResponse])
def list_customers(
    db: DbSession,
    _: ReadCustomers,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    q: str | None = None,
    is_active: bool | None = None,
) -> dict:
    stmt = select(Customer).order_by(Customer.name)
    if q:
        pattern = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Customer.name).like(pattern),
                func.lower(Customer.company).like(pattern),
                func.lower(Customer.email).like(pattern),
                func.lower(Customer.code).like(pattern),
            )
        )
    if is_active is not None:
        stmt = stmt.where(Customer.is_active.is_(is_active))
    customers, total = paginate(db, stmt, page, page_size)
    stats = _stats(db, [customer.id for customer in customers])
    items = []
    for customer in customers:
        schema = CustomerResponse.model_validate(customer)
        order_count, spend = stats.get(customer.id, (0, 0.0))
        schema.order_count = order_count
        schema.total_spend = spend
        items.append(schema)
    return page_response(items, total, page, page_size)


@router.get("/{customer_id}", response_model=CustomerResponse)
def get_customer(customer_id: int, db: DbSession, _: ReadCustomers) -> CustomerResponse:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise NotFoundError("Customer not found")
    schema = CustomerResponse.model_validate(customer)
    order_count, spend = _stats(db, [customer.id]).get(customer.id, (0, 0.0))
    schema.order_count = order_count
    schema.total_spend = spend
    return schema


@router.post("", response_model=CustomerResponse, status_code=201)
def create_customer(
    payload: CustomerCreate, db: DbSession, actor: WriteCustomers
) -> CustomerResponse:
    customer = Customer(
        code=next_number(db, "customer", "CUS"),
        **payload.model_dump(),
    )
    db.add(customer)
    db.flush()
    record_audit(db, actor, "customer.created", "customer", customer.id, {"name": customer.name})
    db.commit()
    db.refresh(customer)
    return CustomerResponse.model_validate(customer)


@router.patch("/{customer_id}", response_model=CustomerResponse)
def update_customer(
    customer_id: int, payload: CustomerUpdate, db: DbSession, actor: WriteCustomers
) -> CustomerResponse:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise NotFoundError("Customer not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_active") is False:
        open_orders = db.scalar(
            select(func.count(Order.id)).where(
                Order.customer_id == customer.id,
                Order.status.in_(
                    [
                        OrderStatus.PENDING.value,
                        OrderStatus.CONFIRMED.value,
                        OrderStatus.PICKING.value,
                        OrderStatus.PACKED.value,
                        OrderStatus.SHIPPED.value,
                    ]
                ),
            )
        )
        if open_orders:
            raise ConflictError(
                "Customers with open orders cannot be deactivated", code="customer_has_orders"
            )
    for field, value in data.items():
        setattr(customer, field, value)
    record_audit(db, actor, "customer.updated", "customer", customer.id, {})
    db.commit()
    db.refresh(customer)
    return CustomerResponse.model_validate(customer)
