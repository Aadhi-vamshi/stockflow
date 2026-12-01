"""Human-friendly document numbering backed by PostgreSQL sequences.

Native sequences are non-transactional and non-blocking, so order creation is
serialised only by the inventory row locks that actually protect stock.
"""

from sqlalchemy import text
from sqlalchemy.orm import Session

SEQUENCE_NAMES = {
    "sales_order": "stockflow_sales_order_seq",
    "purchase_order": "stockflow_purchase_order_seq",
    "stock_transfer": "stockflow_stock_transfer_seq",
    "shipment": "stockflow_shipment_seq",
    "customer": "stockflow_customer_seq",
    "supplier": "stockflow_supplier_seq",
}


def next_number(db: Session, name: str, prefix: str) -> str:
    sequence = SEQUENCE_NAMES.get(name)
    if sequence is None:
        raise ValueError(f"Unknown document sequence: {name}")
    value = db.execute(text(f"SELECT nextval('{sequence}')")).scalar_one()
    return f"{prefix}-{value:05d}"
