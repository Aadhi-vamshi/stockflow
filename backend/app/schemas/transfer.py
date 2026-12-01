"""Stock transfer schemas."""

from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.schemas.catalog import ProductBrief, WarehouseBrief
from app.schemas.common import ORMModel


class TransferItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0, le=100000)


class TransferCreate(BaseModel):
    source_warehouse_id: int
    destination_warehouse_id: int
    notes: str = Field(default="", max_length=2000)
    items: list[TransferItemCreate] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def _validate(self) -> "TransferCreate":
        if self.source_warehouse_id == self.destination_warehouse_id:
            raise ValueError("Source and destination warehouses must differ")
        ids = [item.product_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each product may appear only once per transfer")
        return self


class TransferItemResponse(ORMModel):
    id: int
    product_id: int
    quantity: int
    product: ProductBrief


class TransferResponse(ORMModel):
    id: int
    transfer_number: str
    source_warehouse: WarehouseBrief
    destination_warehouse: WarehouseBrief
    status: str
    notes: str
    items: list[TransferItemResponse]
    created_at: datetime
    updated_at: datetime
    approved_at: datetime | None
    dispatched_at: datetime | None
    received_at: datetime | None
    cancelled_at: datetime | None
    cancel_reason: str | None
    total_units: int = 0


class TransferCancelRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
