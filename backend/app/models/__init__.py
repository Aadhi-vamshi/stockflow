"""Model registry - importing this module registers every table on Base.metadata."""

from app.models.audit import AuditLog, IdempotencyKey
from app.models.customer import Customer
from app.models.login_rate_limit import LoginRateLimit
from app.models.order import Order, OrderItem, Shipment
from app.models.product import Category, Product
from app.models.supplier import PurchaseOrder, PurchaseOrderItem, Supplier
from app.models.transfer import StockTransfer, StockTransferItem
from app.models.user import Role, User
from app.models.warehouse import Inventory, InventoryMovement, Warehouse

__all__ = [
    "AuditLog",
    "Category",
    "Customer",
    "IdempotencyKey",
    "Inventory",
    "InventoryMovement",
    "LoginRateLimit",
    "Order",
    "OrderItem",
    "Product",
    "PurchaseOrder",
    "PurchaseOrderItem",
    "Role",
    "Shipment",
    "StockTransfer",
    "StockTransferItem",
    "Supplier",
    "User",
    "Warehouse",
]
