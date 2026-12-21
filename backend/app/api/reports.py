import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_permission
from app.core.database import get_db
from app.models.auth import User
from app.models.menu import Product
from app.models.orders import Customer, DeliveryAssignment, Expense, Order, OrderItem, Payment, Refund

router = APIRouter(prefix="/api/reports", tags=["Reports"])

IST = ZoneInfo("Asia/Kolkata")


class ExpenseIn(BaseModel):
    expense_date: Optional[str] = None
    category: str = Field(..., min_length=1, max_length=80)
    description: str = Field(..., min_length=1)
    amount_paise: int = Field(..., ge=1)
    payment_method: str = Field("CASH", pattern="^(CASH|UPI|BANK)$")
    reference_number: Optional[str] = None
    notes: Optional[str] = None


def _parse_dates(start_date: Optional[str], end_date: Optional[str], range_key: str = "30d"):
    now_ist = datetime.now(IST)
    today_ist = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)

    if range_key == "today":
        s_ist, e_ist = today_ist, now_ist
    elif range_key == "yesterday":
        s_ist, e_ist = today_ist - timedelta(days=1), today_ist
    elif range_key == "7d":
        s_ist, e_ist = today_ist - timedelta(days=7), now_ist
    elif range_key == "this_week":
        s_ist, e_ist = today_ist - timedelta(days=today_ist.weekday()), now_ist
    elif range_key == "this_month":
        s_ist, e_ist = today_ist.replace(day=1), now_ist
    elif range_key == "last_month":
        first_this = today_ist.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        s_ist, e_ist = last_prev.replace(day=1), first_this
    elif range_key == "this_year":
        s_ist, e_ist = today_ist.replace(month=1, day=1), now_ist
    elif range_key == "custom" and start_date:
        s_ist = datetime.fromisoformat(start_date).replace(tzinfo=IST)
        e_ist = (
            datetime.fromisoformat(end_date).replace(hour=23, minute=59, second=59, tzinfo=IST)
            if end_date
            else now_ist
        )
    else:
        s_ist, e_ist = today_ist - timedelta(days=30), now_ist

    return s_ist.astimezone(timezone.utc), e_ist.astimezone(timezone.utc)


@router.get("/overview")
def get_reports_overview(
    range_key: str = Query("30d", alias="range"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("reports", "view")),
):
    start_dt, end_dt = _parse_dates(start_date, end_date, range_key)

    orders = (
        db.query(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product).joinedload(Product.category), joinedload(Order.customer))
        .filter(Order.created_at >= start_dt, Order.created_at <= end_dt)
        .all()
    )
    valid_orders = [o for o in orders if o.status not in ("CANCELLED", "REJECTED")]
    cancelled_orders = [o for o in orders if o.status in ("CANCELLED", "REJECTED")]

    total_orders = len(orders)
    gross_sales = sum(o.grand_total_paise for o in valid_orders)

    # Payments in range
    payments = db.query(Payment).filter(Payment.created_at >= start_dt, Payment.created_at <= end_dt).all()
    paid_payments = [p for p in payments if p.status == "PAID"]
    cash_collected = sum(p.paid_amount_paise or p.amount_paise for p in paid_payments if p.method == "CASH")
    upi_collected = sum(p.paid_amount_paise or p.amount_paise for p in paid_payments if p.method == "UPI")
    collected_amount = cash_collected + upi_collected
    pending_amount = sum(p.amount_paise for p in payments if p.status == "PENDING")
    failed_amount = sum(p.amount_paise for p in payments if p.status == "FAILED")

    refunds = db.query(Refund).filter(Refund.status == "REFUNDED", Refund.created_at >= start_dt, Refund.created_at <= end_dt).all()
    refunded_amount = sum(r.refund_amount_paise for r in refunds)

    # Expenses in range
    expenses = db.query(Expense).filter(Expense.expense_date >= start_dt, Expense.expense_date <= end_dt).all()
    total_expenses = sum(e.amount_paise for e in expenses)
    ingredient_costs = sum(
        e.amount_paise for e in expenses if e.category in ("Chicken Purchase", "Egg Purchase", "Oil and Masala", "Vegetables")
    )
    packaging_costs = sum(e.amount_paise for e in expenses if e.category == "Packaging")
    other_expenses = total_expenses - ingredient_costs - packaging_costs

    net_sales = gross_sales - refunded_amount
    net_profit = net_sales - total_expenses

    # Daily series
    day_map: dict[str, dict] = {}
    for o in valid_orders:
        d_str = o.created_at.astimezone(IST).strftime("%d %b") if o.created_at.tzinfo else o.created_at.strftime("%d %b")
        if d_str not in day_map:
            day_map[d_str] = {"label": d_str, "orders": 0, "sales_paise": 0}
        day_map[d_str]["orders"] += 1
        day_map[d_str]["sales_paise"] += o.grand_total_paise
    daily_series = list(day_map.values())
    aov = int(gross_sales / len(valid_orders)) if valid_orders else 0
    highest_day = max(daily_series, key=lambda x: x["sales_paise"], default=None)
    lowest_day = min(daily_series, key=lambda x: x["sales_paise"], default=None)

    # Product-wise sales
    prod_map: dict[str, dict] = {}
    for o in valid_orders:
        for i in o.items:
            if i.product_name not in prod_map:
                cat_name = i.product.category.name if i.product and i.product.category else "Menu"
                prod_map[i.product_name] = {
                    "product_name": i.product_name,
                    "category_name": cat_name,
                    "total_qty": 0,
                    "half_plate_qty": 0,
                    "full_plate_qty": 0,
                    "total_revenue_paise": 0,
                }
            prod_map[i.product_name]["total_qty"] += i.quantity
            prod_map[i.product_name]["total_revenue_paise"] += i.total_price_paise
            if i.variant_name and "half" in i.variant_name.lower():
                prod_map[i.product_name]["half_plate_qty"] += i.quantity
            elif i.variant_name and "full" in i.variant_name.lower():
                prod_map[i.product_name]["full_plate_qty"] += i.quantity

    product_sales = []
    for p in prod_map.values():
        p["avg_selling_price_paise"] = int(p["total_revenue_paise"] / p["total_qty"]) if p["total_qty"] else 0
        product_sales.append(p)
    product_sales.sort(key=lambda x: x["total_revenue_paise"], reverse=True)

    # Order status breakdown
    status_counts: dict[str, int] = {}
    for o in orders:
        status_counts[o.status] = status_counts.get(o.status, 0) + 1
    delivered_count = status_counts.get("DELIVERED", 0)
    completion_rate = round((delivered_count / total_orders) * 100, 1) if total_orders else 0
    cancellation_rate = round((len(cancelled_orders) / total_orders) * 100, 1) if total_orders else 0

    # Customer analytics
    all_custs = db.query(Customer).all()
    repeat_custs = sum(1 for c in all_custs if c.total_orders >= 2)

    # Delivery analytics
    deliveries = db.query(DeliveryAssignment).filter(DeliveryAssignment.assigned_at >= start_dt, DeliveryAssignment.assigned_at <= end_dt).all()
    del_completed = sum(1 for d in deliveries if d.status == "DELIVERED")
    del_failed = sum(1 for d in deliveries if d.status == "FAILED")

    return {
        "summary": {
            "total_orders": total_orders,
            "total_sales_paise": gross_sales,
            "collected_amount_paise": collected_amount,
            "pending_payments_paise": pending_amount,
            "cancelled_orders": len(cancelled_orders),
            "refunded_amount_paise": refunded_amount,
            "total_expenses_paise": total_expenses,
            "net_profit_paise": net_profit,
        },
        "sales": {
            "daily_series": daily_series,
            "average_order_value_paise": aov,
            "highest_sales_day": highest_day,
            "lowest_sales_day": lowest_day,
        },
        "products": product_sales,
        "payments": {
            "cash_collection_paise": cash_collected,
            "upi_collection_paise": upi_collected,
            "pending_payments_paise": pending_amount,
            "failed_payments_paise": failed_amount,
            "refunded_amount_paise": refunded_amount,
        },
        "orders": {
            "status_counts": status_counts,
            "completion_rate": completion_rate,
            "cancellation_rate": cancellation_rate,
        },
        "customers": {
            "total_customers": len(all_custs),
            "repeat_customers": repeat_custs,
            "new_customers": len(all_custs) - repeat_custs,
        },
        "delivery": {
            "total_deliveries": len(deliveries),
            "completed_deliveries": del_completed,
            "failed_deliveries": del_failed,
        },
        "profit": {
            "gross_sales_paise": gross_sales,
            "refunds_paise": refunded_amount,
            "net_sales_paise": net_sales,
            "ingredient_costs_paise": ingredient_costs,
            "packaging_costs_paise": packaging_costs,
            "other_expenses_paise": other_expenses,
            "net_profit_paise": net_profit,
        },
    }


@router.get("/expenses")
def list_expenses(
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("reports", "view")),
):
    q = db.query(Expense)
    if category and category != "ALL":
        q = q.filter(Expense.category == category)
    return q.order_by(Expense.expense_date.desc()).all()


@router.post("/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("reports", "create")),
):
    exp_dt = (
        datetime.fromisoformat(payload.expense_date).replace(tzinfo=timezone.utc)
        if payload.expense_date
        else datetime.now(timezone.utc)
    )
    exp = Expense(
        expense_date=exp_dt,
        category=payload.category,
        description=payload.description,
        amount_paise=payload.amount_paise,
        payment_method=payload.payment_method,
        reference_number=payload.reference_number,
        notes=payload.notes,
        added_by_id=current_user.id,
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return exp


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(expense_id: int, db: Session = Depends(get_db), _: User = Depends(require_permission("reports", "delete"))):
    exp = db.query(Expense).filter(Expense.id == expense_id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(exp)
    db.commit()


# Keep legacy /summary and /export/csv endpoints working
@router.get("/summary")
def get_reports_summary(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("reports", "view")),
):
    start_dt, end_dt = _parse_dates(start_date, end_date, "custom" if start_date else "30d")
    base_q = db.query(Order).filter(Order.created_at >= start_dt, Order.created_at <= end_dt)
    total_orders = base_q.count()
    valid_q = base_q.filter(Order.status.notin_(["CANCELLED", "REJECTED"]))
    total_sales_paise = valid_q.with_entities(func.coalesce(func.sum(Order.grand_total_paise), 0)).scalar() or 0
    cancelled_orders = base_q.filter(Order.status.in_(["CANCELLED", "REJECTED"])).count()

    product_rows = (
        db.query(OrderItem.product_name, func.coalesce(func.sum(OrderItem.quantity), 0), func.coalesce(func.sum(OrderItem.total_price_paise), 0))
        .join(Order, Order.id == OrderItem.order_id)
        .filter(Order.created_at >= start_dt, Order.created_at <= end_dt, Order.status.notin_(["CANCELLED", "REJECTED"]))
        .group_by(OrderItem.product_name)
        .order_by(func.sum(OrderItem.total_price_paise).desc())
        .all()
    )
    payment_rows = (
        valid_q.with_entities(Order.payment_method, func.count(Order.id), func.coalesce(func.sum(Order.grand_total_paise), 0))
        .group_by(Order.payment_method)
        .all()
    )
    status_rows = base_q.with_entities(Order.status, func.count(Order.id)).group_by(Order.status).all()

    return {
        "start_date": start_dt.date().isoformat(),
        "end_date": end_dt.date().isoformat(),
        "total_orders": total_orders,
        "total_sales_paise": int(total_sales_paise),
        "cancelled_orders": cancelled_orders,
        "product_sales": [{"product_name": r[0], "quantity": int(r[1]), "revenue_paise": int(r[2])} for r in product_rows],
        "payment_sales": [{"method": r[0], "count": int(r[1]), "amount_paise": int(r[2])} for r in payment_rows],
        "status_breakdown": [{"status": r[0], "count": int(r[1])} for r in status_rows],
    }


@router.get("/export/csv")
def export_orders_csv(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("reports", "view")),
):
    start_dt, end_dt = _parse_dates(start_date, end_date, "custom" if start_date else "30d")
    orders = (
        db.query(Order)
        .options(joinedload(Order.customer))
        .filter(Order.created_at >= start_dt, Order.created_at <= end_dt)
        .order_by(Order.created_at.desc())
        .all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Order ID", "Date", "Customer", "WhatsApp", "Type", "Status", "Payment", "Payment Status", "Total (INR)"])
    for o in orders:
        writer.writerow([o.order_number, o.created_at.isoformat(), o.customer.name if o.customer else "", o.customer.whatsapp_number if o.customer else "", o.fulfillment_type, o.status, o.payment_method, o.payment_status, f"{o.grand_total_paise / 100:.2f}"])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mamta_orders_report.csv"},
    )
