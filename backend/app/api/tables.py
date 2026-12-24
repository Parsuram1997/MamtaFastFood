import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_owner, require_staff_or_owner
from app.core.database import get_db
from app.models.auth import User
from app.models.menu import Product, ProductVariant, apply_product_discount
from app.models.orders import Customer, Order, OrderItem, OrderStatusHistory, Payment
from app.models.settings import RestaurantSettings
from app.models.tables import DiningTable, TableKOT, TableReservation, TableSession

router = APIRouter(prefix="/api/tables", tags=["Table Management"])


def utcnow():
    return datetime.now(timezone.utc)


class TableCreateIn(BaseModel):
    table_number: str = Field(..., min_length=1, max_length=30)
    capacity: int = Field(4, ge=1, le=30)
    section: str = Field("Main Hall", min_length=1, max_length=80)
    assigned_waiter_id: Optional[int] = None
    allow_seat_sharing: bool = False
    is_active: bool = True


class TableUpdateIn(BaseModel):
    table_number: Optional[str] = Field(None, min_length=1, max_length=30)
    capacity: Optional[int] = Field(None, ge=1, le=30)
    section: Optional[str] = None
    assigned_waiter_id: Optional[int] = None
    allow_seat_sharing: Optional[bool] = None
    status: Optional[str] = Field(None, pattern="^(AVAILABLE|OCCUPIED|BILL_PENDING|RESERVED|CLEANING)$")
    is_active: Optional[bool] = None


class TableOrderItemIn(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    quantity: int = Field(..., ge=1, le=50)


class TableOrderCreateIn(BaseModel):
    guests_count: int = Field(2, ge=1, le=30)
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    session_id: Optional[int] = None
    new_session: bool = False
    waiter_id: Optional[int] = None
    notes: Optional[str] = None
    items: List[TableOrderItemIn] = Field(..., min_length=1)


class TableBillIn(BaseModel):
    session_id: Optional[int] = None
    payment_method: str = Field("CASH", pattern="^(CASH|UPI|CARD|ONLINE)$")
    other_charges_paise: int = Field(0, ge=0)
    settle_now: bool = True


class ReservationCreateIn(BaseModel):
    table_id: int
    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_phone: str = Field(..., min_length=6, max_length=20)
    guests_count: int = Field(2, ge=1, le=30)
    reserved_for: str = Field(..., min_length=1, max_length=40)
    notes: Optional[str] = None


def _get_or_create_walkin_customer(db: Session, restaurant_id: int) -> Customer:
    cust = db.query(Customer).filter(Customer.restaurant_id == restaurant_id, Customer.whatsapp_number == "DINEIN-WALKIN").first()
    if not cust:
        cust = Customer(restaurant_id=restaurant_id, name="Dine-In Guest", whatsapp_number="DINEIN-WALKIN")
        db.add(cust)
        db.flush()
    return cust


def _serialize_session(s: TableSession, t: DiningTable) -> dict:
    kots_out = []
    subtotal_paise = 0
    other_charges_paise = 0
    all_paid = True
    for k in s.kots:
        ord_obj = k.order
        if ord_obj:
            subtotal_paise += ord_obj.subtotal_paise
            other_charges_paise += ord_obj.delivery_charge_paise
            if ord_obj.payment_status != "PAID":
                all_paid = False
        kots_out.append(
            {
                "id": k.id,
                "kot_number": k.kot_number,
                "status": k.status,
                "order_id": k.order_id,
                "order_number": ord_obj.order_number if ord_obj else None,
                "payment_status": ord_obj.payment_status if ord_obj else "PENDING",
                "created_at": k.created_at,
                "items": [
                    {
                        "id": it.id,
                        "product_id": it.product_id,
                        "product_name": it.product_name,
                        "variant_name": it.variant_name,
                        "product_image_url": it.product.image_url if it.product else None,
                        "quantity": it.quantity,
                        "unit_price_paise": it.unit_price_paise,
                        "total_price_paise": it.total_price_paise,
                    }
                    for it in (ord_obj.items if ord_obj else [])
                ],
            }
        )
    return {
        "id": s.id,
        "guests_count": s.guests_count,
        "waiter_name": s.waiter.full_name if s.waiter else (t.waiter.full_name if t.waiter else "Unassigned"),
        "status": s.status,
        "started_at": s.started_at,
        "subtotal_paise": subtotal_paise,
        "other_charges_paise": other_charges_paise,
        "grand_total_paise": subtotal_paise + other_charges_paise,
        "all_paid": all_paid,
        "kots": kots_out,
    }


def _serialize_table(t: DiningTable, db: Session) -> dict:
    active_sessions_rows = (
        db.query(TableSession)
        .options(
            joinedload(TableSession.waiter),
            joinedload(TableSession.kots).joinedload(TableKOT.order).joinedload(Order.items).joinedload(OrderItem.product),
        )
        .filter(TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"]))
        .order_by(TableSession.id.asc())
        .all()
    )

    active_sessions = [_serialize_session(s, t) for s in active_sessions_rows]
    settings_row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == t.restaurant_id).first()
    gst_rate = settings_row.tax_rate_percent if (settings_row and settings_row.tax_enabled and settings_row.tax_rate_percent > 0) else 0
    gst_inclusive = bool(settings_row.tax_inclusive) if settings_row else False
    gst_number = settings_row.gst_number if settings_row else None
    for sess in active_sessions:
        sess_gst = (
            round(sess["subtotal_paise"] * gst_rate / (100 + gst_rate))
            if gst_rate > 0 and gst_inclusive
            else round(sess["subtotal_paise"] * gst_rate / 100)
            if gst_rate > 0
            else 0
        )
        sess["gst_rate_percent"] = gst_rate
        sess["gst_paise"] = sess_gst
        sess["tax_inclusive"] = gst_inclusive
        sess["gst_number"] = gst_number
        if sess["other_charges_paise"] == 0 and sess_gst > 0 and not gst_inclusive:
            sess["grand_total_paise"] = sess["subtotal_paise"] + sess_gst
    occupied_seats = sum(s["guests_count"] for s in active_sessions)
    free_seats = max(0, t.capacity - occupied_seats)

    # Self-heal stale BILL_PENDING when all active sessions are already paid
    if t.status == "BILL_PENDING" and active_sessions and all(s["all_paid"] for s in active_sessions):
        for s_row in active_sessions_rows:
            if s_row.status == "BILL_PENDING":
                s_row.status = "ACTIVE"
        t.status = "OCCUPIED"
        db.commit()

    return {
        "id": t.id,
        "table_number": t.table_number,
        "capacity": t.capacity,
        "occupied_seats": occupied_seats,
        "free_seats": free_seats,
        "allow_seat_sharing": bool(getattr(t, "allow_seat_sharing", False)),
        "section": t.section,
        "status": t.status,
        "assigned_waiter_id": t.assigned_waiter_id,
        "waiter_name": t.waiter.full_name if t.waiter else None,
        "is_active": t.is_active,
        "active_session": active_sessions[0] if active_sessions else None,
        "active_sessions": active_sessions,
    }


@router.get("/stats")
def get_table_stats(db: Session = Depends(get_db), current_user: User = Depends(require_staff_or_owner)):
    rid = current_user.restaurant_id or 1
    tables = db.query(DiningTable).filter(DiningTable.restaurant_id == rid, DiningTable.is_active.is_(True)).all()
    return {
        "available": sum(1 for t in tables if t.status == "AVAILABLE"),
        "occupied": sum(1 for t in tables if t.status == "OCCUPIED"),
        "bill_pending": sum(1 for t in tables if t.status == "BILL_PENDING"),
        "reserved": sum(1 for t in tables if t.status == "RESERVED"),
        "cleaning": sum(1 for t in tables if t.status == "CLEANING"),
        "total": len(tables),
    }


@router.get("")
def list_tables(
    section: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_owner),
):
    rid = current_user.restaurant_id or 1
    q = db.query(DiningTable).options(joinedload(DiningTable.waiter)).filter(DiningTable.restaurant_id == rid)
    if section and section != "ALL":
        q = q.filter(DiningTable.section == section)
    tables = q.order_by(DiningTable.table_number.asc()).all()
    return [_serialize_table(t, db) for t in tables]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_table(
    payload: TableCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    rid = current_user.restaurant_id or 1
    num = payload.table_number.strip().upper()
    if db.query(DiningTable).filter(DiningTable.restaurant_id == rid, DiningTable.table_number == num).first():
        raise HTTPException(status_code=400, detail=f"Table {num} already exists in this restaurant")

    t = DiningTable(
        restaurant_id=rid,
        table_number=num,
        capacity=payload.capacity,
        section=payload.section.strip(),
        assigned_waiter_id=payload.assigned_waiter_id,
        allow_seat_sharing=payload.allow_seat_sharing,
        is_active=payload.is_active,
        status="AVAILABLE",
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return _serialize_table(t, db)


@router.patch("/{table_id}")
def update_table(
    table_id: int,
    payload: TableUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    rid = current_user.restaurant_id or 1
    t = db.query(DiningTable).filter(DiningTable.id == table_id, DiningTable.restaurant_id == rid).first()
    if not t:
        raise HTTPException(status_code=404, detail="Table not found")

    if payload.table_number is not None:
        num = payload.table_number.strip().upper()
        dup = db.query(DiningTable).filter(DiningTable.restaurant_id == rid, DiningTable.table_number == num, DiningTable.id != t.id).first()
        if dup:
            raise HTTPException(status_code=400, detail=f"Table {num} already exists")
        t.table_number = num
    if payload.capacity is not None:
        t.capacity = payload.capacity
    if payload.section is not None:
        t.section = payload.section.strip()
    if payload.assigned_waiter_id is not None:
        t.assigned_waiter_id = payload.assigned_waiter_id or None
    if payload.allow_seat_sharing is not None:
        t.allow_seat_sharing = payload.allow_seat_sharing
    if payload.status is not None:
        t.status = payload.status
    if payload.is_active is not None:
        t.is_active = payload.is_active

    db.commit()
    db.refresh(t)
    return _serialize_table(t, db)


@router.post("/{table_id}/orders", status_code=status.HTTP_201_CREATED)
def add_table_order(
    table_id: int,
    payload: TableOrderCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_owner),
):
    rid = current_user.restaurant_id or 1
    t = db.query(DiningTable).filter(DiningTable.id == table_id, DiningTable.restaurant_id == rid).first()
    if not t:
        raise HTTPException(status_code=404, detail="Table not found")

    session = None
    if payload.session_id:
        session = (
            db.query(TableSession)
            .filter(TableSession.id == payload.session_id, TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"]))
            .first()
        )
    elif not payload.new_session:
        session = (
            db.query(TableSession)
            .filter(TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"]))
            .order_by(TableSession.id.desc())
            .first()
        )

    if not session:
        existing_count = db.query(TableSession).filter(TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"])).count()
        if existing_count > 0 and not t.allow_seat_sharing:
            raise HTTPException(status_code=400, detail="Seat sharing is disabled for this table by the Owner")
        session = TableSession(
            restaurant_id=rid,
            table_id=t.id,
            guests_count=payload.guests_count,
            waiter_id=payload.waiter_id or t.assigned_waiter_id or current_user.id,
            status="ACTIVE",
        )
        db.add(session)
        db.flush()

    t.status = "OCCUPIED"
    if payload.customer_phone and payload.customer_phone.strip():
        phone_clean = payload.customer_phone.strip()
        cust = db.query(Customer).filter(Customer.restaurant_id == rid, Customer.whatsapp_number == phone_clean).first()
        if not cust:
            cust = Customer(
                restaurant_id=rid,
                name=(payload.customer_name or "Dine-In Guest").strip(),
                whatsapp_number=phone_clean,
            )
            db.add(cust)
            db.flush()
        elif payload.customer_name and payload.customer_name.strip():
            cust.name = payload.customer_name.strip()
    else:
        cust = _get_or_create_walkin_customer(db, rid)

    subtotal_paise = 0
    order_items: list[OrderItem] = []
    for item_in in payload.items:
        prod = db.query(Product).filter(Product.id == item_in.product_id, Product.restaurant_id == rid).first()
        if not prod:
            raise HTTPException(status_code=400, detail=f"Product {item_in.product_id} not found")
        unit_price = prod.price_paise
        effective_discount = prod.discount_percent or 0
        variant_name = None
        if item_in.variant_id:
            v = db.query(ProductVariant).filter(ProductVariant.id == item_in.variant_id, ProductVariant.product_id == prod.id).first()
            if v:
                unit_price = v.price_paise
                if (v.discount_percent or 0) > 0:
                    effective_discount = v.discount_percent
                variant_name = v.variant_name
        unit_price = apply_product_discount(unit_price, effective_discount)
        line_total = unit_price * item_in.quantity
        subtotal_paise += line_total
        order_items.append(
            OrderItem(
                product_id=prod.id,
                variant_id=item_in.variant_id,
                variant_name=variant_name,
                product_name=prod.name,
                quantity=item_in.quantity,
                unit_price_paise=unit_price,
                total_price_paise=line_total,
            )
        )

    order_number = f"DINE-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    order = Order(
        restaurant_id=rid,
        order_number=order_number,
        customer_id=cust.id,
        table_id=t.id,
        session_id=session.id,
        source="DINE_IN",
        fulfillment_type="DINE_IN",
        delivery_address=f"Table {t.table_number} ({t.section})",
        status="PREPARING",
        payment_method="CASH",
        payment_status="PENDING",
        subtotal_paise=subtotal_paise,
        delivery_charge_paise=0,
        grand_total_paise=subtotal_paise,
        notes=payload.notes,
        items=order_items,
    )
    db.add(order)
    db.flush()

    kot_num = f"KOT-{db.query(TableKOT).count() + 101}"
    kot = TableKOT(
        restaurant_id=rid,
        session_id=session.id,
        order_id=order.id,
        kot_number=kot_num,
        status="PREPARING",
    )
    db.add(kot)
    db.flush()
    order.kot_id = kot.id

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            previous_status=None,
            new_status="PREPARING",
            updated_by_id=current_user.id,
            notes=f"Dine-in {kot_num} for Table {t.table_number}",
        )
    )
    db.add(
        Payment(
            order_id=order.id,
            amount_paise=subtotal_paise,
            method="CASH",
            status="PENDING",
            verification_status="PENDING_VERIFICATION",
        )
    )
    from app.services.inventory_service import process_order_inventory_on_status
    process_order_inventory_on_status(db, order, "NEW", "PREPARING", current_user.id)
    db.commit()
    db.refresh(t)
    return _serialize_table(t, db)


@router.post("/{table_id}/bill")
def generate_table_bill(
    table_id: int,
    payload: TableBillIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_owner),
):
    rid = current_user.restaurant_id or 1
    t = db.query(DiningTable).filter(DiningTable.id == table_id, DiningTable.restaurant_id == rid).first()
    if not t:
        raise HTTPException(status_code=404, detail="Table not found")

    q = db.query(TableSession).filter(TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"]))
    if payload.session_id:
        q = q.filter(TableSession.id == payload.session_id)
    session = q.order_by(TableSession.id.desc()).first()
    if not session:
        raise HTTPException(status_code=400, detail="No active session on this table")

    orders = db.query(Order).filter(Order.session_id == session.id).all()
    if not orders:
        raise HTTPException(status_code=400, detail="No orders in this session")

    settings_row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rid).first()
    gst_rate = settings_row.tax_rate_percent if (settings_row and settings_row.tax_enabled and settings_row.tax_rate_percent > 0) else 0
    gst_inclusive = bool(settings_row.tax_inclusive) if settings_row else False
    total_sub = sum(o.subtotal_paise for o in orders)
    gst_paise = round(total_sub * gst_rate / 100) if (gst_rate > 0 and not gst_inclusive) else 0
    extra_paise = (payload.other_charges_paise or 0) + gst_paise
    if extra_paise > 0:
        orders[0].delivery_charge_paise = extra_paise
        orders[0].grand_total_paise = orders[0].subtotal_paise + extra_paise
    elif payload.other_charges_paise == 0 and gst_paise == 0:
        orders[0].delivery_charge_paise = 0
        orders[0].grand_total_paise = orders[0].subtotal_paise

    if payload.settle_now:
        from app.services.inventory_service import process_order_inventory_on_status
        for o in orders:
            prev_o_status = o.status
            o.payment_method = payload.payment_method
            o.payment_status = "PAID"
            o.status = "DELIVERED"
            process_order_inventory_on_status(db, o, prev_o_status, "DELIVERED", current_user.id)
            for p in db.query(Payment).filter(Payment.order_id == o.id).all():
                p.method = payload.payment_method
                p.status = "PAID"
                p.paid_amount_paise = o.grand_total_paise
                p.verification_status = "VERIFIED"
                p.received_by_id = current_user.id
                p.paid_at = utcnow()
        session.status = "ACTIVE"
        other_pending = (
            db.query(TableSession)
            .filter(TableSession.table_id == t.id, TableSession.id != session.id, TableSession.status == "BILL_PENDING")
            .count()
        )
        t.status = "BILL_PENDING" if other_pending > 0 else "OCCUPIED"
    else:
        has_unpaid = any(o.payment_status != "PAID" for o in orders)
        if has_unpaid:
            session.status = "BILL_PENDING"
            t.status = "BILL_PENDING"
        else:
            session.status = "ACTIVE"
            t.status = "OCCUPIED"

    db.commit()
    db.refresh(t)
    return _serialize_table(t, db)


@router.post("/{table_id}/close")
def close_table(
    table_id: int,
    session_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_owner),
):
    rid = current_user.restaurant_id or 1
    t = db.query(DiningTable).filter(DiningTable.id == table_id, DiningTable.restaurant_id == rid).first()
    if not t:
        raise HTTPException(status_code=404, detail="Table not found")

    q = db.query(TableSession).filter(TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"]))
    if session_id:
        q = q.filter(TableSession.id == session_id)
    session = q.order_by(TableSession.id.desc()).first()
    if session:
        unpaid = db.query(Order).filter(Order.session_id == session.id, Order.payment_status != "PAID").count()
        if unpaid > 0:
            raise HTTPException(status_code=400, detail="Settle all orders before closing the table")
        session.status = "COMPLETED"
        session.ended_at = utcnow()
        db.flush()

    remaining = db.query(TableSession).filter(TableSession.table_id == t.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"])).count()
    t.status = "OCCUPIED" if remaining > 0 else "AVAILABLE"
    db.commit()
    db.refresh(t)
    return _serialize_table(t, db)


@router.get("/reservations/list")
def list_reservations(db: Session = Depends(get_db), current_user: User = Depends(require_staff_or_owner)):
    rid = current_user.restaurant_id or 1
    rows = (
        db.query(TableReservation)
        .options(joinedload(TableReservation.table))
        .filter(TableReservation.restaurant_id == rid)
        .order_by(TableReservation.id.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "table_id": r.table_id,
            "table_number": r.table.table_number if r.table else "-",
            "customer_name": r.customer_name,
            "customer_phone": r.customer_phone,
            "guests_count": r.guests_count,
            "reserved_for": r.reserved_for,
            "notes": r.notes,
            "status": r.status,
        }
        for r in rows
    ]


@router.post("/reservations", status_code=status.HTTP_201_CREATED)
def create_reservation(
    payload: ReservationCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_owner),
):
    rid = current_user.restaurant_id or 1
    t = db.query(DiningTable).filter(DiningTable.id == payload.table_id, DiningTable.restaurant_id == rid).first()
    if not t:
        raise HTTPException(status_code=404, detail="Table not found")

    resv = TableReservation(
        restaurant_id=rid,
        table_id=t.id,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        guests_count=payload.guests_count,
        reserved_for=payload.reserved_for,
        notes=payload.notes,
        status="CONFIRMED",
    )
    t.status = "RESERVED"
    db.add(resv)
    db.commit()
    db.refresh(resv)
    return {"id": resv.id, "table_number": t.table_number, "status": resv.status}
