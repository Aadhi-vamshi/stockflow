"""Reproducible demo data for StockFlow (fictional electronics distributor).

Run manually:
    python -m app.seed            # seed only when the database is empty
    python -m app.seed --reset    # wipe demo data and reseed (never in production)

The seed is refused unless ALLOW_DEMO_SEED=true, and in production it additionally
requires SEED_DEMO_DATA=true.
"""

import argparse
import logging
import sys
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, func, select

from app.core.config import settings
from app.core.constants import (
    PurchaseOrderStatus,
    RoleName,
    ShipmentStatus,
    TransferStatus,
)
from app.core.permissions import ROLE_DESCRIPTIONS, ROLE_PERMISSIONS
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.audit import AuditLog, IdempotencyKey
from app.models.customer import Customer
from app.models.order import Order, OrderItem, Shipment
from app.models.product import Category, Product
from app.models.supplier import PurchaseOrder, PurchaseOrderItem, Supplier
from app.models.transfer import StockTransfer, StockTransferItem
from app.models.user import Role, User
from app.models.warehouse import Inventory, InventoryMovement, Warehouse
from app.schemas.procurement import (
    PurchaseOrderCreate,
    PurchaseOrderItemCreate,
    ReceiveItem,
    ReceiveRequest,
)
from app.schemas.sales import OrderCreate, OrderItemCreate, PickItem, PickRequest, ShipRequest
from app.schemas.transfer import TransferCreate, TransferItemCreate
from app.services import fulfillment, inventory, purchases, transfers
from app.services import orders as order_service
from app.services.numbering import next_number

logger = logging.getLogger("stockflow.seed")

PASSWORD = "Demo@12345"
ADMIN_PASSWORD_FALLBACK = "Admin@12345"

ROLE_USER_NAMES = {
    RoleName.ADMIN: ("Aarav Mehta", "admin@stockflow.dev"),
    RoleName.INVENTORY_MANAGER: ("Priya Sharma", "inventory@stockflow.dev"),
    RoleName.WAREHOUSE_STAFF: ("Rahul Verma", "warehouse@stockflow.dev"),
    RoleName.ORDER_MANAGER: ("Sneha Iyer", "orders@stockflow.dev"),
    RoleName.PROCUREMENT_MANAGER: ("Karthik Rao", "procurement@stockflow.dev"),
}

CATEGORIES = [
    ("Laptops", "Business laptops, ultrabooks and creator machines"),
    ("Smartphones", "Flagship and mid-range smartphones"),
    ("Audio & Wearables", "Headphones, earbuds and smart wearables"),
    ("Tablets", "Tablets and detachable computing devices"),
    ("Networking", "Routers, switches and mesh networking gear"),
    ("Accessories", "Keyboards, mice, docks, chargers and cables"),
]

# sku, name, category, cost, price, unit, initial HYD, initial BLR, min level
PRODUCTS = [
    ("LAP-ULTRA-14", "Aurex UltraBook 14", "Laptops", 62500, 79999, "unit", 34, 18, 12),
    ("LAP-PRO-16", "Aurex Studio Pro 16", "Laptops", 92500, 119999, "unit", 16, 9, 8),
    ("LAP-GAME-15", "NovaBlade Gaming 15", "Laptops", 78500, 99999, "unit", 12, 6, 5),
    ("PHN-FLAG-01", "Zenith X1 Flagship", "Smartphones", 48500, 62999, "unit", 55, 30, 20),
    ("PHN-MID-02", "Zenith A5", "Smartphones", 18500, 24999, "unit", 90, 45, 25),
    ("PHN-BUDGET-03", "Zenith Lite Go", "Smartphones", 8200, 11999, "unit", 120, 70, 30),
    ("AUD-ANC-01", "PulseWave ANC Headphones", "Audio & Wearables", 6500, 9999, "unit", 60, 32, 15),
    ("AUD-EAR-02", "PulseWave Air Earbuds", "Audio & Wearables", 2400, 3999, "unit", 140, 80, 40),
    ("AUD-WATCH-03", "ChronoFit Smartwatch", "Audio & Wearables", 5200, 7999, "unit", 8, 4, 10),
    ("TAB-SLATE-11", "SlateTab 11", "Tablets", 28500, 37999, "unit", 22, 12, 8),
    ("TAB-MINI-08", "SlateTab Mini 8", "Tablets", 14200, 18999, "unit", 35, 20, 12),
    ("NET-MESH-01", "MeshLink AX3000 Router", "Networking", 6800, 9499, "unit", 48, 26, 15),
    ("NET-SWITCH-08", "MeshLink 8-Port Switch", "Networking", 2100, 3299, "unit", 75, 40, 20),
    ("ACC-DOCK-07", "PortHub 7-in-1 Dock", "Accessories", 1850, 2999, "unit", 110, 60, 25),
    ("ACC-KEY-01", "Aurex Mechanical Keyboard", "Accessories", 2900, 4499, "unit", 9, 5, 10),
    ("ACC-MOUSE-02", "Aurex Precision Mouse", "Accessories", 1100, 1899, "unit", 130, 75, 30),
]

WAREHOUSES = [
    {
        "code": "HYD-01",
        "name": "Hyderabad Distribution Hub",
        "address_line1": "Plot 42, Gachibowli Industrial Estate",
        "address_line2": "Serilingampally",
        "city": "Hyderabad",
        "state": "Telangana",
        "postal_code": "500032",
        "contact_name": "Rahul Verma",
        "phone": "+91 40 4567 8900",
        "email": "hyd@stockflow.dev",
    },
    {
        "code": "BLR-01",
        "name": "Bangalore Fulfillment Centre",
        "address_line1": "18/2, Peenya Industrial Area",
        "address_line2": "Phase II",
        "city": "Bangalore",
        "state": "Karnataka",
        "postal_code": "560058",
        "contact_name": "Deepa Nair",
        "phone": "+91 80 4123 7700",
        "email": "blr@stockflow.dev",
    },
]

CUSTOMERS = [
    ("Nexa Retail Pvt Ltd", "Ananya Rao", "ananya@nexaretail.example", "Hyderabad", "Telangana"),
    (
        "TechnoMart Solutions",
        "Vikram Shetty",
        "vikram@technomart.example",
        "Bangalore",
        "Karnataka",
    ),
    ("Orbit Enterprises", "Meera Krishnan", "meera@orbit.example", "Chennai", "Tamil Nadu"),
    ("Brightline Stores", "Aditya Joshi", "aditya@brightline.example", "Pune", "Maharashtra"),
    ("Metro Office Supplies", "Farah Khan", "farah@metrooffice.example", "Hyderabad", "Telangana"),
    ("Digital Dunes", "Rohan Kapoor", "rohan@digitaldunes.example", "Mumbai", "Maharashtra"),
    ("Campus Tech Hub", "Divya Menon", "divya@campustech.example", "Bangalore", "Karnataka"),
    (
        "Summit Traders",
        "Suresh Babu",
        "suresh@summittraders.example",
        "Vijayawada",
        "Andhra Pradesh",
    ),
]

SUPPLIERS = [
    (
        "Aurex Devices Ltd",
        "Nitin Agarwal",
        "sales@aurexdevices.example",
        "Shenzhen",
        "Guangdong",
        "Net 45",
    ),
    (
        "Zenith Mobile India",
        "Kavita Desai",
        "orders@zenithmobile.example",
        "Noida",
        "Uttar Pradesh",
        "Net 30",
    ),
    ("PulseWave Audio", "Joseph Mathew", "supply@pulsewave.example", "Kochi", "Kerala", "Net 15"),
    (
        "MeshLink Networks",
        "Harpreet Singh",
        "b2b@meshlink.example",
        "Gurugram",
        "Haryana",
        "Net 30",
    ),
]


def _get_or_create_role(db, name: RoleName) -> Role:
    role = db.scalar(select(Role).where(Role.name == name.value))
    if role is None:
        role = Role(
            name=name.value,
            description=ROLE_DESCRIPTIONS[name.value],
            permissions=sorted(ROLE_PERMISSIONS[name.value]),
        )
        db.add(role)
        db.flush()
    return role


def _wipe(db) -> None:
    for model in (
        IdempotencyKey,
        AuditLog,
        Shipment,
        OrderItem,
        Order,
        StockTransferItem,
        StockTransfer,
        PurchaseOrderItem,
        PurchaseOrder,
        InventoryMovement,
        Inventory,
        Product,
        Category,
        Customer,
        Supplier,
        User,
        Role,
    ):
        db.execute(delete(model))
    db.commit()


def seed_demo_data(reset: bool = False) -> bool:
    if not settings.demo_seed_allowed:
        raise RuntimeError(
            "Demo seeding is disabled. Set ALLOW_DEMO_SEED=true "
            "(and SEED_DEMO_DATA=true in production)."
        )

    with SessionLocal() as db:
        if reset:
            logger.warning("Resetting demo data (explicit --reset)")
            _wipe(db)
        elif db.scalar(select(func.count(User.id))):
            logger.info("Database already contains users — demo seed skipped")
            return False

        # --- Roles and users -----------------------------------------------------
        roles: dict[str, Role] = {}
        for role_name in RoleName:
            roles[role_name.value] = _get_or_create_role(db, role_name)

        admin_email = settings.demo_admin_email.lower()
        admin_password = settings.demo_admin_password or ADMIN_PASSWORD_FALLBACK
        users: dict[str, User] = {}
        for role_name, (full_name, email) in ROLE_USER_NAMES.items():
            password = admin_password if role_name == RoleName.ADMIN else PASSWORD
            user = User(
                email=admin_email if role_name == RoleName.ADMIN else email,
                full_name=full_name,
                hashed_password=hash_password(password),
                role_id=roles[role_name.value].id,
                is_active=True,
            )
            db.add(user)
            users[role_name.value] = user
        db.flush()
        admin = users[RoleName.ADMIN.value]
        order_manager = users[RoleName.ORDER_MANAGER.value]
        procurement = users[RoleName.PROCUREMENT_MANAGER.value]

        # --- Warehouses ----------------------------------------------------------
        warehouses: dict[str, Warehouse] = {}
        for data in WAREHOUSES:
            warehouse = Warehouse(**data, is_active=True)
            db.add(warehouse)
            warehouses[data["code"]] = warehouse
        db.flush()

        # --- Catalogue ------------------------------------------------------------
        categories: dict[str, Category] = {}
        for name, description in CATEGORIES:
            category = Category(name=name, description=description)
            db.add(category)
            categories[name] = category
        db.flush()

        products: dict[str, Product] = {}
        for sku, name, category, cost, price, unit, *_ in PRODUCTS:
            product = Product(
                sku=sku,
                name=name,
                description=f"{name} — supplied by {category.lower()} division.",
                category_id=categories[category].id,
                cost_price=Decimal(str(cost)),
                selling_price=Decimal(str(price)),
                unit=unit,
                is_archived=False,
            )
            db.add(product)
            products[sku] = product
        db.flush()

        # --- Customers and suppliers ---------------------------------------------
        customers: list[Customer] = []
        for name, contact, email, city, state in CUSTOMERS:
            customer = Customer(
                code=next_number(db, "customer", "CUS"),
                name=name,
                company=name,
                email=email,
                phone=f"+91 9{len(customers) + 1}0000 12{len(customers) + 1}4",
                address_line1=f"{10 + len(customers)} Business Park",
                city=city,
                state=state,
                postal_code=f"5{len(customers) + 1}000{len(customers)}",
                country="India",
                notes=f"Primary contact: {contact}",
                is_active=True,
            )
            db.add(customer)
            customers.append(customer)
        db.flush()

        suppliers: list[Supplier] = []
        for name, contact, email, city, state, terms in SUPPLIERS:
            supplier = Supplier(
                code=next_number(db, "supplier", "SUP"),
                name=name,
                contact_name=contact,
                email=email,
                phone="+91 80 4000 1200",
                address_line1="Industrial Plot 7",
                city=city,
                state=state,
                postal_code="560001",
                country="India",
                payment_terms=terms,
                notes=f"Vendor contact: {contact}",
                is_active=True,
            )
            db.add(supplier)
            suppliers.append(supplier)
        db.flush()

        # --- Opening stock --------------------------------------------------------
        hyd = warehouses["HYD-01"]
        blr = warehouses["BLR-01"]
        for sku, _name, _cat, _cost, _price, _unit, qty_hyd, qty_blr, min_level in PRODUCTS:
            product = products[sku]
            for warehouse, qty in ((hyd, qty_hyd), (blr, qty_blr)):
                inventory.adjust_stock(
                    db,
                    user=admin,
                    product_id=product.id,
                    warehouse_id=warehouse.id,
                    movement_type="initial_stock",
                    quantity=qty,
                    reason="Opening stock — demo seed",
                    min_stock_level=min_level,
                )

        # --- Purchase orders ------------------------------------------------------
        po_specs = [
            {
                "supplier": suppliers[0],
                "status": PurchaseOrderStatus.RECEIVED,
                "days_ago": 24,
                "lines": [("LAP-ULTRA-14", 20, 61500), ("LAP-PRO-16", 10, 91000)],
                "receive_ratio": 1.0,
            },
            {
                "supplier": suppliers[1],
                "status": PurchaseOrderStatus.PARTIALLY_RECEIVED,
                "days_ago": 12,
                "lines": [("PHN-FLAG-01", 30, 47500), ("PHN-MID-02", 60, 18100)],
                "receive_ratio": 0.5,
            },
            {
                "supplier": suppliers[2],
                "status": PurchaseOrderStatus.APPROVED,
                "days_ago": 6,
                "lines": [("AUD-ANC-01", 40, 6300), ("AUD-EAR-02", 80, 2350)],
                "receive_ratio": 0.0,
            },
            {
                "supplier": suppliers[3],
                "status": PurchaseOrderStatus.PENDING_APPROVAL,
                "days_ago": 3,
                "lines": [("NET-MESH-01", 25, 6600), ("NET-SWITCH-08", 50, 2050)],
                "receive_ratio": 0.0,
            },
            {
                "supplier": suppliers[0],
                "status": PurchaseOrderStatus.DRAFT,
                "days_ago": 1,
                "lines": [("TAB-SLATE-11", 15, 27900)],
                "receive_ratio": 0.0,
            },
        ]

        for index, spec in enumerate(po_specs):
            supplier = spec["supplier"]
            payload = PurchaseOrderCreate(
                supplier_id=supplier.id,
                warehouse_id=hyd.id,
                order_date=date.today() - timedelta(days=spec["days_ago"]),
                expected_date=date.today() + timedelta(days=7 - index),
                notes="Demo procurement cycle",
                items=[
                    PurchaseOrderItemCreate(
                        product_id=products[sku].id,
                        quantity_ordered=qty,
                        unit_cost=Decimal(str(cost)),
                    )
                    for sku, qty, cost in spec["lines"]
                ],
            )
            po = purchases.create_purchase_order(db, user=procurement, payload=payload)
            po.order_date = payload.order_date
            po.created_at = datetime.now(UTC) - timedelta(days=spec["days_ago"])
            if spec["status"] in {
                PurchaseOrderStatus.PENDING_APPROVAL,
                PurchaseOrderStatus.APPROVED,
                PurchaseOrderStatus.PARTIALLY_RECEIVED,
                PurchaseOrderStatus.RECEIVED,
            }:
                purchases.submit_purchase_order(db, user=procurement, po_id=po.id)
            if spec["status"] in {
                PurchaseOrderStatus.APPROVED,
                PurchaseOrderStatus.PARTIALLY_RECEIVED,
                PurchaseOrderStatus.RECEIVED,
            }:
                purchases.approve_purchase_order(db, user=procurement, po_id=po.id)
                po.approved_at = datetime.now(UTC) - timedelta(days=spec["days_ago"] - 1)
            if spec["receive_ratio"] > 0:
                receive_lines = [
                    ReceiveItem(
                        item_id=item.id,
                        quantity=max(1, int(item.quantity_ordered * spec["receive_ratio"])),
                    )
                    for item in po.items
                ]
                purchases.receive_purchase_order(
                    db,
                    user=procurement,
                    po_id=po.id,
                    payload=ReceiveRequest(items=receive_lines, notes="Demo receipt"),
                )
            db.flush()

        # --- Sales orders ---------------------------------------------------------
        order_specs = [
            {
                "customer": customers[0],
                "days_ago": 13,
                "status": "delivered",
                "lines": [("LAP-ULTRA-14", 3), ("ACC-DOCK-07", 5)],
                "carrier": "Blue Dart",
                "warehouse": hyd,
            },
            {
                "customer": customers[1],
                "days_ago": 9,
                "status": "delivered",
                "lines": [("PHN-FLAG-01", 4), ("AUD-EAR-02", 6)],
                "carrier": "Delhivery",
                "warehouse": blr,
            },
            {
                "customer": customers[2],
                "days_ago": 4,
                "status": "shipped",
                "lines": [("TAB-SLATE-11", 2), ("ACC-KEY-01", 2)],
                "carrier": "DTDC",
                "warehouse": hyd,
            },
            {
                "customer": customers[3],
                "days_ago": 2,
                "status": "packed",
                "lines": [("AUD-ANC-01", 4), ("AUD-WATCH-03", 2)],
                "warehouse": blr,
            },
            {
                "customer": customers[4],
                "days_ago": 1,
                "status": "picking",
                "lines": [("NET-MESH-01", 6), ("NET-SWITCH-08", 4)],
                "warehouse": hyd,
            },
            {
                "customer": customers[5],
                "days_ago": 1,
                "status": "confirmed",
                "lines": [("PHN-MID-02", 8)],
                "warehouse": blr,
            },
            {
                "customer": customers[6],
                "days_ago": 0,
                "status": "pending",
                "lines": [("LAP-PRO-16", 1), ("ACC-MOUSE-02", 3)],
                "warehouse": hyd,
            },
            {
                "customer": customers[7],
                "days_ago": 0,
                "status": "pending",
                "lines": [("PHN-BUDGET-03", 12), ("AUD-EAR-02", 5)],
                "warehouse": blr,
            },
            {
                "customer": customers[2],
                "days_ago": 0,
                "status": "cancelled",
                "lines": [("LAP-GAME-15", 2)],
                "warehouse": hyd,
            },
        ]

        for spec in order_specs:
            warehouse = spec["warehouse"]
            payload = OrderCreate(
                customer_id=spec["customer"].id,
                warehouse_id=warehouse.id,
                notes="Demo order",
                items=[
                    OrderItemCreate(product_id=products[sku].id, quantity=qty)
                    for sku, qty in spec["lines"]
                ],
            )
            order, _ = order_service.create_order(db, user=order_manager, payload=payload)
            created = datetime.now(UTC) - timedelta(days=spec["days_ago"], hours=3)
            order.created_at = created
            status = spec["status"]

            if status != "pending":
                if status == "cancelled":
                    order_service.cancel_order(
                        db,
                        user=order_manager,
                        order_id=order.id,
                        reason="Customer changed requirement",
                    )
                else:
                    order_service.transition_status(
                        db, user=order_manager, order_id=order.id, target="confirmed"
                    )
                    order.confirmed_at = created + timedelta(hours=2)
                    if status in {"picking", "packed", "shipped", "delivered"}:
                        fulfillment.pick_order(
                            db,
                            user=users[RoleName.WAREHOUSE_STAFF.value],
                            order_id=order.id,
                            payload=PickRequest(
                                items=[
                                    PickItem(order_item_id=item.id, picked_quantity=item.quantity)
                                    for item in order.items
                                ]
                            ),
                        )
                        order.packing_started_at = created + timedelta(hours=5)
                    if status in {"packed", "shipped", "delivered"}:
                        fulfillment.pack_order(
                            db,
                            user=users[RoleName.WAREHOUSE_STAFF.value],
                            order_id=order.id,
                        )
                        order.packed_at = created + timedelta(hours=8)
                    if status in {"shipped", "delivered"}:
                        fulfillment.ship_order(
                            db,
                            user=users[RoleName.WAREHOUSE_STAFF.value],
                            order_id=order.id,
                            payload=ShipRequest(
                                carrier=spec["carrier"],
                                tracking_number=f"TRK{100000 + order.id * 37}",
                            ),
                        )
                        order.shipped_at = created + timedelta(hours=20)
                        if order.shipment:
                            order.shipment.shipped_at = order.shipped_at
                    if status == "delivered":
                        fulfillment.deliver_order(
                            db,
                            user=order_manager,
                            order_id=order.id,
                        )
                        order.delivered_at = created + timedelta(hours=48)
                        if order.shipment:
                            order.shipment.delivered_at = order.delivered_at
                            order.shipment.status = ShipmentStatus.DELIVERED.value
            db.flush()

        # --- Transfers ------------------------------------------------------------
        transfer_specs = [
            {
                "status": TransferStatus.RECEIVED,
                "lines": [("ACC-MOUSE-02", 10)],
                "days_ago": 8,
            },
            {
                "status": TransferStatus.IN_TRANSIT,
                "lines": [("PHN-BUDGET-03", 15)],
                "days_ago": 2,
            },
            {
                "status": TransferStatus.APPROVED,
                "lines": [("NET-SWITCH-08", 8)],
                "days_ago": 1,
            },
            {
                "status": TransferStatus.REQUESTED,
                "lines": [("AUD-EAR-02", 12)],
                "days_ago": 0,
            },
        ]
        for spec in transfer_specs:
            transfer = transfers.create_transfer(
                db,
                user=admin,
                payload=TransferCreate(
                    source_warehouse_id=hyd.id,
                    destination_warehouse_id=blr.id,
                    notes="Rebalance stock between Hyderabad and Bangalore",
                    items=[
                        TransferItemCreate(product_id=products[sku].id, quantity=qty)
                        for sku, qty in spec["lines"]
                    ],
                ),
            )
            transfer.created_at = datetime.now(UTC) - timedelta(days=spec["days_ago"])
            status = spec["status"]
            if status in {
                TransferStatus.APPROVED,
                TransferStatus.IN_TRANSIT,
                TransferStatus.RECEIVED,
            }:
                transfers.approve_transfer(db, user=admin, transfer_id=transfer.id)
                transfer.approved_at = datetime.now(UTC) - timedelta(
                    days=spec["days_ago"], hours=-2
                )
            if status in {TransferStatus.IN_TRANSIT, TransferStatus.RECEIVED}:
                transfers.dispatch_transfer(db, user=admin, transfer_id=transfer.id)
                transfer.dispatched_at = datetime.now(UTC) - timedelta(
                    days=spec["days_ago"], hours=-4
                )
            if status == TransferStatus.RECEIVED:
                transfers.receive_transfer(db, user=admin, transfer_id=transfer.id)
                transfer.received_at = datetime.now(UTC) - timedelta(
                    days=spec["days_ago"], hours=-6
                )
            db.flush()

        db.commit()
        logger.info(
            "Demo seed complete: %d products, %d orders, %d purchase orders, %d transfers",
            len(PRODUCTS),
            len(order_specs),
            len(po_specs),
            len(transfer_specs),
        )
        return True


def ensure_seed_if_configured() -> None:
    """Seed on startup when the database is empty and demo seeding is enabled."""
    if not settings.demo_seed_allowed:
        return
    with SessionLocal() as db:
        has_users = bool(db.scalar(select(func.count(User.id))))
    if not has_users:
        seed_demo_data()


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed StockFlow demo data")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Delete existing demo data before seeding (refused in production)",
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if args.reset and settings.is_production:
        print("Refusing to reset demo data in a production environment.", file=sys.stderr)
        return 2
    try:
        seeded = seed_demo_data(reset=args.reset)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print("Demo data seeded." if seeded else "Nothing to do (database already seeded).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
