"""API router aggregation."""

from fastapi import APIRouter

from app.api.routes import (
    auth,
    catalog,
    customers,
    fulfillment,
    inventory,
    orders,
    purchases,
    reports,
    suppliers,
    transfers,
    users,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(catalog.router)
api_router.include_router(inventory.router)
api_router.include_router(customers.router)
api_router.include_router(orders.router)
api_router.include_router(fulfillment.router)
api_router.include_router(transfers.router)
api_router.include_router(suppliers.router)
api_router.include_router(purchases.router)
api_router.include_router(reports.router)
