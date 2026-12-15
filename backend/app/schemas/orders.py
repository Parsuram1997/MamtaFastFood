from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class WebhookOrderItemIn(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    variant_name: Optional[str] = None
    quantity: int = Field(..., ge=1)


class AiSensyOrderWebhookIn(BaseModel):
    event_id: str = Field(..., min_length=1, max_length=120)
    customer_name: str = Field(..., min_length=1, max_length=150)
    whatsapp_number: str = Field(..., min_length=8, max_length=20)
    fulfillment_type: str = Field("DELIVERY", pattern="^(DELIVERY|PICKUP)$")
    delivery_address: Optional[str] = None
    delivery_landmark: Optional[str] = None
    payment_method: str = Field("CASH", pattern="^(CASH|UPI)$")
    notes: Optional[str] = None
    items: List[WebhookOrderItemIn] = Field(..., min_length=1)


class OrderItemOut(BaseModel):
    id: int
    product_id: int
    variant_id: Optional[int] = None
    variant_name: Optional[str] = None
    product_name: str
    product_image_url: Optional[str] = None
    quantity: int
    unit_price_paise: int
    total_price_paise: int

    model_config = {"from_attributes": True}


class OrderStatusHistoryOut(BaseModel):
    id: int
    previous_status: Optional[str] = None
    new_status: str
    updated_by_id: Optional[int] = None
    notes: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class OrderOut(BaseModel):
    id: int
    order_number: str
    source: str
    fulfillment_type: str
    delivery_address: Optional[str] = None
    delivery_landmark: Optional[str] = None
    status: str
    subtotal_paise: int
    delivery_charge_paise: int
    grand_total_paise: int
    payment_method: str
    payment_status: str
    notes: Optional[str] = None
    customer_id: int
    customer_name: str
    whatsapp_number: str
    created_at: datetime
    items: List[OrderItemOut] = []
    status_history: List[OrderStatusHistoryOut] = []


class OrderStatusUpdateIn(BaseModel):
    status: str = Field(
        ...,
        pattern="^(NEW|ACCEPTED|REJECTED|PREPARING|READY_FOR_PICKUP|PICKED_UP|OUT_FOR_DELIVERY|DELIVERED|CANCELLED)$",
    )
    notes: Optional[str] = None
