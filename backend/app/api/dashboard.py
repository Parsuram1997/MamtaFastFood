from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_permission
from app.core.database import get_db
from app.models.auth import User
from app.models.orders import Order, OrderItem
from app.schemas.dashboard import (
    DashboardStatsResponse,
    PopularItem,
    RecentOrderItem,
    SalesPoint,
    SourceBreakdownItem,
)

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("dashboard", "view")),
):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    # Today's totals (excluding CANCELLED/REJECTED from sales)
    today_orders_q = db.query(Order).filter(Order.created_at >= today_start)
    today_total_orders = today_orders_q.count()
    today_total_sales_paise = (
        db.query(func.coalesce(func.sum(Order.grand_total_paise), 0))
        .filter(
            Order.created_at >= today_start,
            Order.status.notin_(["CANCELLED", "REJECTED"]),
        )
        .scalar()
        or 0
    )

    # Status counts
    def count_status(*statuses: str) -> int:
        return db.query(Order).filter(Order.status.in_(statuses)).count()

    new_orders = count_status("NEW")
    accepted_orders = count_status("ACCEPTED")
    preparing_orders = count_status("PREPARING")
    ready_orders = count_status("READY_FOR_PICKUP")
    out_for_delivery_orders = count_status("OUT_FOR_DELIVERY")
    completed_orders = count_status("DELIVERED")
    cancelled_orders = count_status("CANCELLED", "REJECTED")
    pending_payments = db.query(Order).filter(Order.payment_status == "PENDING").count()

    # Daily sales (last 7 days)
    daily_sales: list[SalesPoint] = []
    for i in range(6, -1, -1):
        day_start = today_start - timedelta(days=i)
        day_end = day_start + timedelta(days=1)
        row = (
            db.query(
                func.count(Order.id),
                func.coalesce(func.sum(Order.grand_total_paise), 0),
            )
            .filter(
                Order.created_at >= day_start,
                Order.created_at < day_end,
                Order.status.notin_(["CANCELLED", "REJECTED"]),
            )
            .first()
        )
        daily_sales.append(
            SalesPoint(
                label=day_start.strftime("%d %b"),
                orders=row[0] or 0,
                sales_paise=row[1] or 0,
            )
        )

    # Weekly sales (last 4 weeks)
    weekly_sales: list[SalesPoint] = []
    for w in range(3, -1, -1):
        wk_end = today_start + timedelta(days=1) - timedelta(days=w * 7)
        wk_start = wk_end - timedelta(days=7)
        row = (
            db.query(
                func.count(Order.id),
                func.coalesce(func.sum(Order.grand_total_paise), 0),
            )
            .filter(
                Order.created_at >= wk_start,
                Order.created_at < wk_end,
                Order.status.notin_(["CANCELLED", "REJECTED"]),
            )
            .first()
        )
        weekly_sales.append(
            SalesPoint(
                label=f"Wk {4 - w}",
                orders=row[0] or 0,
                sales_paise=row[1] or 0,
            )
        )

    # Monthly sales (last 6 months)
    monthly_sales: list[SalesPoint] = []
    for m in range(5, -1, -1):
        month_idx = (now.month - 1 - m) % 12 + 1
        year_adj = now.year + ((now.month - 1 - m) // 12)
        m_start = datetime(year_adj, month_idx, 1, tzinfo=timezone.utc)
        if month_idx == 12:
            m_end = datetime(year_adj + 1, 1, 1, tzinfo=timezone.utc)
        else:
            m_end = datetime(year_adj, month_idx + 1, 1, tzinfo=timezone.utc)
        row = (
            db.query(
                func.count(Order.id),
                func.coalesce(func.sum(Order.grand_total_paise), 0),
            )
            .filter(
                Order.created_at >= m_start,
                Order.created_at < m_end,
                Order.status.notin_(["CANCELLED", "REJECTED"]),
            )
            .first()
        )
        monthly_sales.append(
            SalesPoint(
                label=m_start.strftime("%b %y"),
                orders=row[0] or 0,
                sales_paise=row[1] or 0,
            )
        )

    # Recent orders (latest 8)
    recent_rows = (
        db.query(Order)
        .options(joinedload(Order.customer))
        .order_by(Order.created_at.desc())
        .limit(8)
        .all()
    )
    recent_orders = [
        RecentOrderItem(
            id=o.id,
            order_number=o.order_number,
            customer_name=o.customer.name if o.customer else "Walk-in",
            whatsapp_number=o.customer.whatsapp_number if o.customer else "",
            status=o.status,
            payment_method=o.payment_method,
            payment_status=o.payment_status,
            grand_total_paise=o.grand_total_paise,
            source=o.source,
            created_at=o.created_at,
        )
        for o in recent_rows
    ]

    # Popular food items (top 5)
    pop_rows = (
        db.query(
            OrderItem.product_id,
            OrderItem.product_name,
            func.coalesce(func.sum(OrderItem.quantity), 0).label("qty"),
            func.coalesce(func.sum(OrderItem.total_price_paise), 0).label("rev"),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .filter(Order.status.notin_(["CANCELLED", "REJECTED"]))
        .group_by(OrderItem.product_id, OrderItem.product_name)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(5)
        .all()
    )
    popular_items = [
        PopularItem(
            product_id=r.product_id,
            product_name=r.product_name,
            total_quantity=int(r.qty or 0),
            total_revenue_paise=int(r.rev or 0),
        )
        for r in pop_rows
    ]

    # Order source breakdown
    src_rows = (
        db.query(
            Order.source,
            func.count(Order.id),
            func.coalesce(func.sum(Order.grand_total_paise), 0),
        )
        .group_by(Order.source)
        .all()
    )
    source_breakdown = [
        SourceBreakdownItem(
            source=r[0],
            count=r[1] or 0,
            sales_paise=r[2] or 0,
        )
        for r in src_rows
    ]

    return DashboardStatsResponse(
        today_total_orders=today_total_orders,
        today_total_sales_paise=today_total_sales_paise,
        new_orders=new_orders,
        accepted_orders=accepted_orders,
        preparing_orders=preparing_orders,
        ready_orders=ready_orders,
        out_for_delivery_orders=out_for_delivery_orders,
        completed_orders=completed_orders,
        cancelled_orders=cancelled_orders,
        pending_payments=pending_payments,
        daily_sales=daily_sales,
        weekly_sales=weekly_sales,
        monthly_sales=monthly_sales,
        recent_orders=recent_orders,
        popular_items=popular_items,
        source_breakdown=source_breakdown,
    )
