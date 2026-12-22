import re
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import has_permission, require_permission
from app.core.database import get_db
from app.models.auth import AuditLog, User
from app.models.orders import Customer, CustomerAddress, DeliveryAssignment, DeliveryStaff, Order, OrderItem

router = APIRouter(prefix="/api/customers", tags=["Customers"])


def _normalize_phone(phone: str) -> str:
    return re.sub(r"[^0-9]", "", phone.strip())


def _classify_customer(orders: List[Order], now: datetime) -> tuple[str, int, int, int, Optional[datetime]]:
    """Compute (customer_type, total_orders, completed_orders, total_spent_paise, last_order_at) from actual orders."""
    total_orders = len(orders)
    completed = [o for o in orders if o.status == "DELIVERED" and o.payment_status != "REFUNDED"]
    valid_non_cancelled = [o for o in orders if o.status not in ("CANCELLED", "REJECTED") and o.payment_status != "REFUNDED"]
    completed_count = len(completed)
    total_spent = sum(o.grand_total_paise for o in completed) if completed else sum(o.grand_total_paise for o in valid_non_cancelled)
    last_order_at = max((o.created_at for o in orders), default=None)

    if last_order_at:
        la = last_order_at if last_order_at.tzinfo else last_order_at.replace(tzinfo=timezone.utc)
        if (now - la) > timedelta(days=60):
            return "INACTIVE", total_orders, completed_count, total_spent, last_order_at

    if completed_count >= 2 or len(valid_non_cancelled) >= 2:
        return "REPEAT", total_orders, completed_count, total_spent, last_order_at
    if completed_count == 1 or len(valid_non_cancelled) == 1:
        return "NEW", total_orders, completed_count, total_spent, last_order_at
    return "PROSPECT", total_orders, completed_count, total_spent, last_order_at


class CustomerUpdateIn(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    whatsapp_number: Optional[str] = Field(None, min_length=8, max_length=20)
    address: Optional[str] = None
    landmark: Optional[str] = None
    notes: Optional[str] = None


def _assigned_customer_ids(db: Session, current_user: User) -> Optional[list[int]]:
    if current_user.role.name != "DELIVERY_BOY" or has_permission(current_user, "customers", "manage"):
        return None
    ds = db.query(DeliveryStaff).filter(DeliveryStaff.user_id == current_user.id).first()
    if not ds:
        return []
    rows = (
        db.query(Order.customer_id)
        .join(DeliveryAssignment, DeliveryAssignment.order_id == Order.id)
        .filter(DeliveryAssignment.delivery_staff_id == ds.id)
        .distinct()
        .all()
    )
    return [r[0] for r in rows if r[0] is not None]


@router.get("/dashboard")
def get_customer_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("customers", "view")),
):
    now = datetime.now(timezone.utc)
    q = db.query(Customer).options(joinedload(Customer.orders))
    allowed_ids = _assigned_customer_ids(db, current_user)
    if allowed_ids is not None:
        q = q.filter(Customer.id.in_(allowed_ids)) if allowed_ids else q.filter(Customer.id == -1)
    customers = q.all()
    total_customers = len(customers)
    new_count = 0
    repeat_count = 0
    inactive_count = 0
    total_sales_paise = 0

    for c in customers:
        ctype, _, _, spent, _ = _classify_customer(c.orders, now)
        total_sales_paise += spent
        if ctype == "NEW":
            new_count += 1
        elif ctype == "REPEAT":
            repeat_count += 1
        elif ctype == "INACTIVE":
            inactive_count += 1

    top_items = (
        db.query(
            OrderItem.product_name,
            func.coalesce(func.sum(OrderItem.quantity), 0).label("qty"),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .filter(Order.status.notin_(["CANCELLED", "REJECTED"]))
        .group_by(OrderItem.product_name)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(5)
        .all()
    )

    return {
        "total_customers": total_customers,
        "new_customers": new_count,
        "repeat_customers": repeat_count,
        "inactive_customers": inactive_count,
        "total_customer_sales_paise": total_sales_paise,
        "top_items": [{"product_name": r[0], "quantity": int(r[1])} for r in top_items],
    }


@router.get("")
def list_customers(
    search: Optional[str] = Query(None),
    filter_type: str = Query("all", alias="filter"),
    sort_by: str = Query("recent", alias="sort"),
    repeat_only: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("customers", "view")),
):
    now = datetime.now(timezone.utc)
    q = db.query(Customer).options(joinedload(Customer.addresses), joinedload(Customer.orders))
    allowed_ids = _assigned_customer_ids(db, current_user)
    if allowed_ids is not None:
        q = q.filter(Customer.id.in_(allowed_ids)) if allowed_ids else q.filter(Customer.id == -1)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(or_(Customer.name.ilike(term), Customer.whatsapp_number.ilike(term)))

    customers = q.all()
    results = []
    for c in customers:
        ctype, total_orders, completed_orders, total_spent, last_order_at = _classify_customer(c.orders, now)
        if repeat_only and ctype != "REPEAT":
            continue
        if filter_type == "new" and ctype != "NEW":
            continue
        if filter_type == "repeat" and ctype != "REPEAT":
            continue
        if filter_type == "inactive" and ctype != "INACTIVE":
            continue
        if filter_type == "recent":
            if not last_order_at:
                continue
            la = last_order_at if last_order_at.tzinfo else last_order_at.replace(tzinfo=timezone.utc)
            if (now - la) > timedelta(days=7):
                continue

        results.append(
            {
                "id": c.id,
                "name": c.name,
                "whatsapp_number": c.whatsapp_number,
                "notes": c.notes,
                "total_orders": total_orders,
                "completed_orders": completed_orders,
                "total_spent_paise": total_spent,
                "customer_type": ctype,
                "customer_since": c.created_at,
                "last_order_at": last_order_at,
                "addresses": [
                    {
                        "id": a.id,
                        "address_line": a.address_line,
                        "landmark": a.landmark,
                        "is_default": a.is_default,
                    }
                    for a in c.addresses
                ],
            }
        )

    if sort_by == "highest_spending":
        results.sort(key=lambda x: x["total_spent_paise"], reverse=True)
    elif sort_by == "most_orders":
        results.sort(key=lambda x: x["total_orders"], reverse=True)
    else:
        results.sort(
            key=lambda x: (x["last_order_at"] or datetime.min.replace(tzinfo=timezone.utc)),
            reverse=True,
        )

    return results


@router.get("/{customer_id}")
def get_customer(
    customer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("customers", "view")),
):
    now = datetime.now(timezone.utc)
    allowed_ids = _assigned_customer_ids(db, current_user)
    if allowed_ids is not None and customer_id not in allowed_ids:
        raise HTTPException(status_code=403, detail="Access restricted to assigned delivery customers")
    cust = (
        db.query(Customer)
        .options(joinedload(Customer.addresses))
        .filter(Customer.id == customer_id)
        .first()
    )
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    orders = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.customer_id == customer_id)
        .order_by(Order.created_at.desc())
        .all()
    )

    ctype, total_orders, completed_orders, total_spent, last_order_at = _classify_customer(orders, now)
    cancelled_orders = sum(1 for o in orders if o.status in ("CANCELLED", "REJECTED"))
    aov = int(total_spent / total_orders) if total_orders > 0 else 0
    default_addr = next((a for a in cust.addresses if a.is_default), cust.addresses[0] if cust.addresses else None)

    return {
        "id": cust.id,
        "name": cust.name,
        "whatsapp_number": cust.whatsapp_number,
        "notes": cust.notes,
        "customer_type": ctype,
        "customer_since": cust.created_at,
        "last_order_at": last_order_at,
        "default_address": default_addr.address_line if default_addr else None,
        "default_landmark": default_addr.landmark if default_addr else None,
        "total_orders": total_orders,
        "delivered_orders": completed_orders,
        "cancelled_orders": cancelled_orders,
        "total_spent_paise": total_spent,
        "average_order_value_paise": aov,
        "addresses": [
            {
                "id": a.id,
                "address_line": a.address_line,
                "landmark": a.landmark,
                "is_default": a.is_default,
            }
            for a in cust.addresses
        ],
        "orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "status": o.status,
                "grand_total_paise": o.grand_total_paise,
                "payment_method": o.payment_method,
                "payment_status": o.payment_status,
                "created_at": o.created_at,
                "items": [
                    {
                        "product_name": i.product_name,
                        "variant_name": i.variant_name,
                        "quantity": i.quantity,
                        "total_price_paise": i.total_price_paise,
                    }
                    for i in o.items
                ],
            }
            for o in orders
        ],
    }


@router.put("/{customer_id}")
def update_customer(
    customer_id: int,
    payload: CustomerUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("customers", "edit")),
):
    cust = db.query(Customer).options(joinedload(Customer.addresses)).filter(Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    if payload.whatsapp_number is not None:
        norm = _normalize_phone(payload.whatsapp_number)
        if len(norm) < 8:
            raise HTTPException(status_code=400, detail="Invalid WhatsApp number")
        dup = db.query(Customer).filter(Customer.whatsapp_number == norm, Customer.id != customer_id).first()
        if dup:
            raise HTTPException(status_code=400, detail="WhatsApp number already belongs to another customer")
        cust.whatsapp_number = norm

    if payload.name is not None:
        cust.name = payload.name.strip()
    if payload.notes is not None:
        cust.notes = payload.notes.strip() or None

    if payload.address is not None and payload.address.strip():
        default_addr = next((a for a in cust.addresses if a.is_default), None)
        if default_addr:
            default_addr.address_line = payload.address.strip()
            if payload.landmark is not None:
                default_addr.landmark = payload.landmark.strip() or None
        else:
            db.add(
                CustomerAddress(
                    customer_id=cust.id,
                    address_line=payload.address.strip(),
                    landmark=payload.landmark.strip() if payload.landmark else None,
                    is_default=True,
                )
            )

    db.add(
        AuditLog(
            user_id=current_user.id,
            action="CUSTOMER_UPDATED",
            entity_type="Customer",
            entity_id=str(cust.id),
            details=f"Updated customer {cust.name} ({cust.whatsapp_number})",
        )
    )
    db.commit()
    db.refresh(cust)
    return {"id": cust.id, "name": cust.name, "whatsapp_number": cust.whatsapp_number, "notes": cust.notes}
