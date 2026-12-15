from datetime import datetime
from typing import List
from pydantic import BaseModel


class SalesPoint(BaseModel):
    label: str
    orders: int
    sales_paise: int


class RecentOrderItem(BaseModel):
    id: int
    order_number: str
    customer_name: str
    whatsapp_number: str
    status: str
    payment_method: str
    payment_status: str
    grand_total_paise: int
    source: str
    created_at: datetime


class PopularItem(BaseModel):
    product_id: int
    product_name: str
    total_quantity: int
    total_revenue_paise: int


class SourceBreakdownItem(BaseModel):
    source: str
    count: int
    sales_paise: int


class DashboardStatsResponse(BaseModel):
    today_total_orders: int
    today_total_sales_paise: int
    new_orders: int
    accepted_orders: int
    preparing_orders: int
    ready_orders: int
    out_for_delivery_orders: int
    completed_orders: int
    cancelled_orders: int
    pending_payments: int
    daily_sales: List[SalesPoint]
    weekly_sales: List[SalesPoint]
    monthly_sales: List[SalesPoint]
    recent_orders: List[RecentOrderItem]
    popular_items: List[PopularItem]
    source_breakdown: List[SourceBreakdownItem]
