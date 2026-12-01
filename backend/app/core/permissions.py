"""Role-based permission catalogue and helpers."""

from app.core.constants import RoleName
from app.core.errors import PermissionDenied
from app.models.user import User

ALL_PERMISSIONS: frozenset[str] = frozenset(
    {
        "dashboard:read",
        "products:read",
        "products:write",
        "categories:read",
        "categories:write",
        "warehouses:read",
        "warehouses:write",
        "inventory:read",
        "inventory:write",
        "movements:read",
        "customers:read",
        "customers:write",
        "orders:read",
        "orders:write",
        "fulfillment:read",
        "fulfillment:write",
        "transfers:read",
        "transfers:write",
        "suppliers:read",
        "suppliers:write",
        "purchases:read",
        "purchases:write",
        "reports:read",
        "users:read",
        "users:write",
        "settings:read",
    }
)

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    RoleName.ADMIN: ALL_PERMISSIONS,
    RoleName.INVENTORY_MANAGER: frozenset(
        {
            "dashboard:read",
            "products:read",
            "products:write",
            "categories:read",
            "categories:write",
            "warehouses:read",
            "warehouses:write",
            "inventory:read",
            "inventory:write",
            "movements:read",
            "customers:read",
            "orders:read",
            "transfers:read",
            "transfers:write",
            "suppliers:read",
            "purchases:read",
            "reports:read",
        }
    ),
    RoleName.WAREHOUSE_STAFF: frozenset(
        {
            "dashboard:read",
            "products:read",
            "warehouses:read",
            "inventory:read",
            "inventory:write",
            "movements:read",
            "orders:read",
            "fulfillment:read",
            "fulfillment:write",
            "transfers:read",
            "transfers:write",
            "reports:read",
        }
    ),
    RoleName.ORDER_MANAGER: frozenset(
        {
            "dashboard:read",
            "products:read",
            "categories:read",
            "warehouses:read",
            "inventory:read",
            "movements:read",
            "customers:read",
            "customers:write",
            "orders:read",
            "orders:write",
            "fulfillment:read",
            "fulfillment:write",
            "transfers:read",
            "reports:read",
        }
    ),
    RoleName.PROCUREMENT_MANAGER: frozenset(
        {
            "dashboard:read",
            "products:read",
            "categories:read",
            "warehouses:read",
            "inventory:read",
            "movements:read",
            "suppliers:read",
            "suppliers:write",
            "purchases:read",
            "purchases:write",
            "reports:read",
        }
    ),
}

ROLE_LABELS: dict[str, str] = {
    RoleName.ADMIN: "Administrator",
    RoleName.INVENTORY_MANAGER: "Inventory Manager",
    RoleName.WAREHOUSE_STAFF: "Warehouse Staff",
    RoleName.ORDER_MANAGER: "Order Manager",
    RoleName.PROCUREMENT_MANAGER: "Procurement Manager",
}

ROLE_DESCRIPTIONS: dict[str, str] = {
    RoleName.ADMIN: "Full access to every module, user management and settings.",
    RoleName.INVENTORY_MANAGER: "Owns products, stock, warehouses and transfers.",
    RoleName.WAREHOUSE_STAFF: "Receives stock, picks/packs orders and handles transfers.",
    RoleName.ORDER_MANAGER: "Manages customers, orders and fulfillment.",
    RoleName.PROCUREMENT_MANAGER: "Manages suppliers and purchase orders.",
}


def permissions_for_role(role_name: str) -> frozenset[str]:
    return ROLE_PERMISSIONS.get(role_name, frozenset())


def user_permissions(user: User) -> set[str]:
    perms = set(permissions_for_role(user.role.name))
    if user.role.permissions:
        perms |= {p for p in user.role.permissions if isinstance(p, str)}
    return perms


def user_has_permission(user: User, permission: str) -> bool:
    return permission in user_permissions(user)


def ensure_permission(user: User, permission: str) -> None:
    if not user_has_permission(user, permission):
        raise PermissionDenied(
            f"Your role ({ROLE_LABELS.get(user.role.name, user.role.name)}) "
            "cannot perform this action"
        )
