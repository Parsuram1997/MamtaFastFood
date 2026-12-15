from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class CustomerAddressOut(BaseModel):
    id: int
    address_line: str
    landmark: Optional[str] = None
    area: Optional[str] = None
    is_default: bool

    model_config = {"from_attributes": True}


class CustomerOrderSummary(BaseModel):
    id: int
    order_number: str
    status: str
    grand_total_paise: int
    payment_method: str
    payment_status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class CustomerOut(BaseModel):
    id: int
    name: str
    whatsapp_number: str
    total_orders: int
    total_spent_paise: int
    last_order_at: Optional[datetime] = None
    addresses: List[CustomerAddressOut] = []

    model_config = {"from_attributes": True}


class CustomerDetailOut(CustomerOut):
    orders: List[CustomerOrderSummary] = []


class CustomerUpdateIn(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    whatsapp_number: Optional[str] = Field(None, min_length=8, max_length=20)
