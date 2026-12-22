import csv
import io
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_any_permission, require_permission
from app.core.database import get_db
from app.core.security import get_password_hash
from app.models.auth import Role, User
from app.models.orders import (
    DeliveryAssignment,
    DeliveryStaff,
    DeliveryStatusHistory,
    DeliveryZone,
    Order,
    Payment,
)
from app.models.settings import RestaurantSettings
from app.services.aisensy import send_aisensy_template

router = APIRouter(prefix="/api/delivery", tags=["Delivery"])

VALID_TRANSITIONS = {
    "PENDING_ASSIGNMENT": {"ASSIGNED", "CANCELLED"},
    "ASSIGNED": {"ACCEPTED", "PICKED_UP", "OUT_FOR_DELIVERY", "CANCELLED"},
    "ACCEPTED": {"PICKED_UP", "OUT_FOR_DELIVERY", "CANCELLED"},
    "PICKED_UP": {"OUT_FOR_DELIVERY", "DELIVERED", "FAILED", "CANCELLED"},
    "OUT_FOR_DELIVERY": {"DELIVERED", "FAILED", "CANCELLED"},
    "DELIVERED": set(),
    "FAILED": {"ASSIGNED", "CANCELLED"},
    "CANCELLED": set(),
}

DELIVERY_TEMPLATES = {
    "ACCEPTED": "order_accepted",
    "PICKED_UP": "order_picked_up",
    "OUT_FOR_DELIVERY": "order_out_for_delivery",
    "DELIVERED": "order_delivered",
    "FAILED": "delivery_failed",
}


# --- Schemas ---
class ZoneIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    delivery_charge_paise: int = Field(0, ge=0)
    min_order_paise: int = Field(0, ge=0)
    estimated_minutes: int = Field(30, ge=5)
    max_distance_km: Optional[int] = Field(None, ge=1)
    delivery_until_time: Optional[str] = None
    is_active: bool = True


class ZoneUpdateIn(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    delivery_charge_paise: Optional[int] = Field(None, ge=0)
    min_order_paise: Optional[int] = Field(None, ge=0)
    estimated_minutes: Optional[int] = Field(None, ge=5)
    max_distance_km: Optional[int] = Field(None, ge=1)
    delivery_until_time: Optional[str] = None
    is_active: Optional[bool] = None


class ZoneOut(ZoneIn):
    id: int
    model_config = {"from_attributes": True}


class DeliveryStaffCreateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    mobile_number: str = Field(..., min_length=8, max_length=20)
    address: Optional[str] = None
    username: str = Field(..., min_length=3, max_length=80)
    password: str = Field(..., min_length=6)
    availability_status: str = Field("AVAILABLE", pattern="^(AVAILABLE|ON_DELIVERY|UNAVAILABLE)$")


class DeliveryStaffUpdateIn(BaseModel):
    name: Optional[str] = None
    mobile_number: Optional[str] = None
    address: Optional[str] = None
    is_active: Optional[bool] = None
    availability_status: Optional[str] = Field(None, pattern="^(AVAILABLE|ON_DELIVERY|UNAVAILABLE)$")


class DeliveryStaffOut(BaseModel):
    id: int
    user_id: int
    username: str
    name: str
    mobile_number: str
    address: Optional[str] = None
    is_active: bool
    availability_status: str
    assigned_count: int = 0
    completed_count: int = 0
    upi_id: Optional[str] = None
    upi_qr_url: Optional[str] = None
    restaurant_name: Optional[str] = None


class AssignDeliveryIn(BaseModel):
    order_id: int
    delivery_staff_id: Optional[int] = None
    zone_id: Optional[int] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class StatusUpdateIn(BaseModel):
    status: str = Field(
        ...,
        pattern="^(PENDING_ASSIGNMENT|ASSIGNED|ACCEPTED|PICKED_UP|OUT_FOR_DELIVERY|DELIVERED|FAILED|CANCELLED)$",
    )
    notes: Optional[str] = None
    failure_reason: Optional[str] = None
    collected_payment_method: Optional[str] = Field(None, pattern="^(CASH|UPI|ONLINE)$")


def _parse_range(range_key: str, start_date: Optional[str], end_date: Optional[str]):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if range_key == "yesterday":
        return today_start - timedelta(days=1), today_start
    if range_key == "7d":
        return today_start - timedelta(days=7), now
    if range_key == "30d":
        return today_start - timedelta(days=30), now
    if range_key == "custom" and start_date:
        s = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
        e = (
            datetime.fromisoformat(end_date).replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
            if end_date
            else now
        )
        return s, e
    return today_start, now


def _serialize_assignment(a: DeliveryAssignment) -> dict:
    o = a.order
    return {
        "id": a.id,
        "order_id": a.order_id,
        "order_number": o.order_number if o else None,
        "order_created_at": o.created_at if o else None,
        "customer_name": o.customer.name if o and o.customer else "Customer",
        "customer_mobile": o.customer.whatsapp_number if o and o.customer else "",
        "delivery_address": o.delivery_address if o else None,
        "delivery_landmark": o.delivery_landmark if o else None,
        "zone_id": a.zone_id,
        "zone_name": a.zone.name if a.zone else None,
        "estimated_minutes": a.zone.estimated_minutes if a.zone else 30,
        "delivery_charge_paise": o.delivery_charge_paise if o else 0,
        "grand_total_paise": o.grand_total_paise if o else 0,
        "payment_method": o.payment_method if o else "CASH",
        "payment_status": o.payment_status if o else "PENDING",
        "delivery_staff_id": a.delivery_staff_id,
        "delivery_staff_name": a.delivery_staff.name if a.delivery_staff else None,
        "status": a.status,
        "failure_reason": a.failure_reason,
        "assigned_at": a.assigned_at,
        "delivered_at": a.delivered_at,
        "items": [
            {
                "product_name": i.product_name,
                "variant_name": i.variant_name,
                "quantity": i.quantity,
                "total_price_paise": i.total_price_paise,
            }
            for i in (o.items if o else [])
        ],
        "status_history": [
            {
                "id": h.id,
                "previous_status": h.previous_status,
                "new_status": h.new_status,
                "notes": h.notes,
                "failure_reason": h.failure_reason,
                "created_at": h.created_at,
            }
            for h in (a.status_history or [])
        ],
    }


# --- 1. Dashboard ---
@router.get("/dashboard")
def get_delivery_dashboard(
    range_key: str = Query("today", alias="range"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("delivery", "view")),
):
    from app.api.deps import has_permission

    s_dt, e_dt = _parse_range(range_key, start_date, end_date)
    q = db.query(DeliveryAssignment).filter(
        DeliveryAssignment.assigned_at >= s_dt,
        DeliveryAssignment.assigned_at <= e_dt,
    )
    if current_user.role.name == "DELIVERY_BOY" or not has_permission(current_user, "delivery", "manage"):
        _sync_delivery_staff_from_users(db)
        ds = db.query(DeliveryStaff).filter(DeliveryStaff.user_id == current_user.id).first()
        if not ds:
            return {
                "total_deliveries": 0,
                "pending_assignment": 0,
                "assigned": 0,
                "out_for_delivery": 0,
                "delivered": 0,
                "failed": 0,
            }
        q = q.filter(DeliveryAssignment.delivery_staff_id == ds.id)
    return {
        "total_deliveries": q.count(),
        "pending_assignment": q.filter(DeliveryAssignment.status == "PENDING_ASSIGNMENT").count(),
        "assigned": q.filter(DeliveryAssignment.status.in_(["ASSIGNED", "ACCEPTED", "PICKED_UP"])).count(),
        "out_for_delivery": q.filter(DeliveryAssignment.status == "OUT_FOR_DELIVERY").count(),
        "delivered": q.filter(DeliveryAssignment.status == "DELIVERED").count(),
        "failed": q.filter(DeliveryAssignment.status == "FAILED").count(),
    }


@router.get("/me", response_model=DeliveryStaffOut)
def get_my_delivery_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("delivery", "view")),
):
    _sync_delivery_staff_from_users(db)
    ds = db.query(DeliveryStaff).options(joinedload(DeliveryStaff.user)).filter(DeliveryStaff.user_id == current_user.id).first()
    if not ds:
        ds = DeliveryStaff(
            user_id=current_user.id,
            name=current_user.full_name,
            mobile_number=current_user.phone or "",
            is_active=current_user.is_active,
            availability_status="AVAILABLE" if current_user.is_active else "OFFLINE",
        )
        db.add(ds)
        db.commit()
        db.refresh(ds)

    assigned_count = (
        db.query(DeliveryAssignment)
        .filter(
            DeliveryAssignment.delivery_staff_id == ds.id,
            DeliveryAssignment.status.notin_(["DELIVERED", "CANCELLED", "FAILED"]),
        )
        .count()
    )
    completed_count = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.delivery_staff_id == ds.id, DeliveryAssignment.status == "DELIVERED")
        .count()
    )
    settings_row = db.query(RestaurantSettings).first()
    return DeliveryStaffOut(
        id=ds.id,
        user_id=ds.user_id,
        username=current_user.username,
        name=ds.name,
        mobile_number=ds.mobile_number,
        address=ds.address,
        is_active=ds.is_active,
        availability_status=ds.availability_status,
        assigned_count=assigned_count,
        completed_count=completed_count,
        upi_id=settings_row.upi_id if settings_row else None,
        upi_qr_url=settings_row.upi_qr_url if settings_row else None,
        restaurant_name=settings_row.restaurant_name if settings_row else None,
    )


class AvailabilityUpdateIn(BaseModel):
    availability_status: str = Field(..., pattern="^(AVAILABLE|OFFLINE|UNAVAILABLE|ON_DELIVERY)$")


@router.patch("/me/availability", response_model=DeliveryStaffOut)
def update_my_availability(
    payload: AvailabilityUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("delivery", "view")),
):
    _sync_delivery_staff_from_users(db)
    ds = db.query(DeliveryStaff).filter(DeliveryStaff.user_id == current_user.id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Delivery profile not found")
    ds.availability_status = payload.availability_status
    db.commit()
    db.refresh(ds)
    return get_my_delivery_profile(db=db, current_user=current_user)


# --- 2. Delivery Zones ---
@router.get("/zones", response_model=List[ZoneOut])
def list_zones(
    search: Optional[str] = Query(None),
    active_only: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("delivery", "view")),
):
    q = db.query(DeliveryZone)
    if search:
        q = q.filter(DeliveryZone.name.ilike(f"%{search.strip()}%"))
    if active_only is True:
        q = q.filter(DeliveryZone.is_active == True)  # noqa: E712
    elif active_only is False:
        q = q.filter(DeliveryZone.is_active == False)  # noqa: E712
    return q.order_by(DeliveryZone.name).all()


@router.post("/zones", response_model=ZoneOut, status_code=status.HTTP_201_CREATED)
def create_zone(payload: ZoneIn, db: Session = Depends(get_db), _: User = Depends(require_permission("delivery", "manage"))):
    if db.query(DeliveryZone).filter(DeliveryZone.name == payload.name.strip()).first():
        raise HTTPException(status_code=400, detail="Delivery zone already exists")
    zone = DeliveryZone(**payload.model_dump())
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return zone


@router.put("/zones/{zone_id}", response_model=ZoneOut)
def update_zone(
    zone_id: int,
    payload: ZoneUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("delivery", "manage")),
):
    zone = db.query(DeliveryZone).filter(DeliveryZone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Delivery zone not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(zone, k, v)
    db.commit()
    db.refresh(zone)
    return zone


@router.delete("/zones/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_zone(zone_id: int, db: Session = Depends(get_db), _: User = Depends(require_permission("delivery", "manage"))):
    zone = db.query(DeliveryZone).filter(DeliveryZone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Delivery zone not found")
    if db.query(DeliveryAssignment).filter(DeliveryAssignment.zone_id == zone_id).first():
        raise HTTPException(
            status_code=400,
            detail="Cannot delete zone referenced by existing deliveries; deactivate it instead",
        )
    db.delete(zone)
    db.commit()


# --- 3. Delivery Staff ---
def _sync_delivery_staff_from_users(db: Session) -> None:
    """Keep DeliveryStaff rows synced with Users who have the DELIVERY_BOY role."""
    delivery_users = (
        db.query(User)
        .join(Role, User.role_id == Role.id)
        .filter(Role.name == "DELIVERY_BOY")
        .all()
    )
    existing_by_uid = {
        ds.user_id: ds for ds in db.query(DeliveryStaff).all() if ds.user_id is not None
    }
    changed = False
    for u in delivery_users:
        ds = existing_by_uid.get(u.id)
        if ds is None:
            db.add(
                DeliveryStaff(
                    user_id=u.id,
                    name=u.full_name,
                    mobile_number=u.phone or "",
                    is_active=u.is_active,
                    availability_status="AVAILABLE" if u.is_active else "OFFLINE",
                )
            )
            changed = True
        else:
            if (
                ds.name != u.full_name
                or (u.phone and ds.mobile_number != u.phone)
                or ds.is_active != u.is_active
            ):
                ds.name = u.full_name
                if u.phone:
                    ds.mobile_number = u.phone
                ds.is_active = u.is_active
                changed = True
    if changed:
        db.commit()


@router.get("/staff", response_model=List[DeliveryStaffOut])
def list_delivery_staff(db: Session = Depends(get_db), _: User = Depends(require_permission("delivery", "view"))):
    _sync_delivery_staff_from_users(db)
    rows = (
        db.query(DeliveryStaff)
        .join(User, DeliveryStaff.user_id == User.id)
        .options(joinedload(DeliveryStaff.user))
        .order_by(DeliveryStaff.id)
        .all()
    )
    out = []
    for ds in rows:
        assigned_count = (
            db.query(DeliveryAssignment)
            .filter(
                DeliveryAssignment.delivery_staff_id == ds.id,
                DeliveryAssignment.status.notin_(["DELIVERED", "CANCELLED"]),
            )
            .count()
        )
        completed_count = (
            db.query(DeliveryAssignment)
            .filter(DeliveryAssignment.delivery_staff_id == ds.id, DeliveryAssignment.status == "DELIVERED")
            .count()
        )
        out.append(
            DeliveryStaffOut(
                id=ds.id,
                user_id=ds.user_id,
                username=ds.user.username if ds.user else "",
                name=ds.name,
                mobile_number=ds.mobile_number,
                address=ds.address,
                is_active=ds.is_active,
                availability_status=ds.availability_status,
                assigned_count=assigned_count,
                completed_count=completed_count,
            )
        )
    return out


@router.post("/staff", response_model=DeliveryStaffOut, status_code=status.HTTP_201_CREATED)
def create_delivery_staff(
    payload: DeliveryStaffCreateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("delivery", "manage")),
):
    if db.query(User).filter(User.username == payload.username.strip()).first():
        raise HTTPException(status_code=400, detail="Username already exists")
    role = db.query(Role).filter(Role.name == "STAFF").first()
    user = User(
        username=payload.username.strip(),
        full_name=payload.name.strip(),
        phone=payload.mobile_number.strip(),
        hashed_password=get_password_hash(payload.password),
        role_id=role.id,
        is_active=True,
    )
    db.add(user)
    db.flush()

    ds = DeliveryStaff(
        user_id=user.id,
        name=payload.name.strip(),
        mobile_number=payload.mobile_number.strip(),
        address=payload.address,
        is_active=True,
        availability_status=payload.availability_status,
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return DeliveryStaffOut(
        id=ds.id,
        user_id=ds.user_id,
        username=user.username,
        name=ds.name,
        mobile_number=ds.mobile_number,
        address=ds.address,
        is_active=ds.is_active,
        availability_status=ds.availability_status,
    )


@router.put("/staff/{staff_id}", response_model=DeliveryStaffOut)
def update_delivery_staff(
    staff_id: int,
    payload: DeliveryStaffUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("delivery", "manage")),
):
    ds = db.query(DeliveryStaff).options(joinedload(DeliveryStaff.user)).filter(DeliveryStaff.id == staff_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Delivery staff not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(ds, k, v)
    if ds.user and payload.is_active is not None:
        ds.user.is_active = payload.is_active
    db.commit()
    db.refresh(ds)
    return DeliveryStaffOut(
        id=ds.id,
        user_id=ds.user_id,
        username=ds.user.username if ds.user else "",
        name=ds.name,
        mobile_number=ds.mobile_number,
        address=ds.address,
        is_active=ds.is_active,
        availability_status=ds.availability_status,
    )


# --- 4. Assignments & Status Workflow ---
@router.get("/unassigned")
def list_unassigned_orders(db: Session = Depends(get_db), _: User = Depends(require_permission("delivery", "view"))):
    assigned_order_ids = [r[0] for r in db.query(DeliveryAssignment.order_id).all()]
    q = (
        db.query(Order)
        .options(joinedload(Order.customer))
        .filter(Order.fulfillment_type == "DELIVERY", Order.status.notin_(["CANCELLED", "REJECTED", "DELIVERED"]))
    )
    if assigned_order_ids:
        q = q.filter(Order.id.notin_(assigned_order_ids))
    orders = q.order_by(Order.created_at.desc()).all()
    return [
        {
            "id": o.id,
            "order_number": o.order_number,
            "customer_name": o.customer.name if o.customer else "Customer",
            "customer_mobile": o.customer.whatsapp_number if o.customer else "",
            "delivery_address": o.delivery_address,
            "grand_total_paise": o.grand_total_paise,
            "created_at": o.created_at,
        }
        for o in orders
    ]


@router.get("/assignments")
def list_assignments(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("delivery", "view")),
):
    q = db.query(DeliveryAssignment).options(
        joinedload(DeliveryAssignment.order).joinedload(Order.customer),
        joinedload(DeliveryAssignment.order).joinedload(Order.items),
        joinedload(DeliveryAssignment.delivery_staff),
        joinedload(DeliveryAssignment.zone),
        joinedload(DeliveryAssignment.status_history),
    )
    from app.api.deps import has_permission

    if current_user.role.name == "DELIVERY_BOY" or not has_permission(current_user, "delivery", "manage"):
        _sync_delivery_staff_from_users(db)
        ds = db.query(DeliveryStaff).filter(DeliveryStaff.user_id == current_user.id).first()
        if not ds:
            return []
        q = q.filter(DeliveryAssignment.delivery_staff_id == ds.id)
    rows = q.order_by(DeliveryAssignment.assigned_at.desc()).all()
    return [_serialize_assignment(a) for a in rows]


@router.post("/assignments")
def create_or_update_assignment(
    payload: AssignDeliveryIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_permission(("delivery", "create"), ("delivery", "manage"))),
):
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if payload.delivery_staff_id is not None:
        ds = db.query(DeliveryStaff).filter(DeliveryStaff.id == payload.delivery_staff_id).first()
        if not ds or not ds.is_active:
            raise HTTPException(status_code=400, detail="Cannot assign inactive or missing delivery staff")

    existing = db.query(DeliveryAssignment).filter(DeliveryAssignment.order_id == payload.order_id).first()
    if existing and existing.status in {"ASSIGNED", "ACCEPTED", "PICKED_UP", "OUT_FOR_DELIVERY"} and payload.status is None:
        raise HTTPException(status_code=409, detail="Order already has an active delivery assignment")

    if not existing:
        init_status = payload.status or ("ASSIGNED" if payload.delivery_staff_id else "PENDING_ASSIGNMENT")
        existing = DeliveryAssignment(
            order_id=payload.order_id,
            delivery_staff_id=payload.delivery_staff_id,
            zone_id=payload.zone_id,
            status=init_status,
            notes=payload.notes,
        )
        db.add(existing)
        db.flush()
        db.add(
            DeliveryStatusHistory(
                assignment_id=existing.id,
                previous_status=None,
                new_status=init_status,
                updated_by_id=current_user.id,
                notes=payload.notes or "Delivery assignment created",
            )
        )
    else:
        prev = existing.status
        if payload.delivery_staff_id is not None:
            existing.delivery_staff_id = payload.delivery_staff_id
        if payload.zone_id is not None:
            existing.zone_id = payload.zone_id
        new_st = payload.status or ("ASSIGNED" if payload.delivery_staff_id else existing.status)
        existing.status = new_st
        db.add(
            DeliveryStatusHistory(
                assignment_id=existing.id,
                previous_status=prev,
                new_status=new_st,
                updated_by_id=current_user.id,
                notes=payload.notes,
            )
        )

    db.commit()
    a = (
        db.query(DeliveryAssignment)
        .options(
            joinedload(DeliveryAssignment.order).joinedload(Order.customer),
            joinedload(DeliveryAssignment.order).joinedload(Order.items),
            joinedload(DeliveryAssignment.delivery_staff),
            joinedload(DeliveryAssignment.zone),
            joinedload(DeliveryAssignment.status_history),
        )
        .filter(DeliveryAssignment.id == existing.id)
        .first()
    )
    return _serialize_assignment(a)


@router.patch("/assignments/{assignment_id}/status")
async def update_assignment_status(
    assignment_id: int,
    payload: StatusUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_permission(("delivery", "edit"), ("delivery", "manage"))),
):
    a = (
        db.query(DeliveryAssignment)
        .options(
            joinedload(DeliveryAssignment.order).joinedload(Order.customer),
            joinedload(DeliveryAssignment.order).joinedload(Order.items),
            joinedload(DeliveryAssignment.delivery_staff),
            joinedload(DeliveryAssignment.zone),
            joinedload(DeliveryAssignment.status_history),
        )
        .filter(DeliveryAssignment.id == assignment_id)
        .first()
    )
    if not a:
        raise HTTPException(status_code=404, detail="Delivery assignment not found")

    from app.api.deps import has_permission

    if current_user.role.name == "DELIVERY_BOY" or not has_permission(current_user, "delivery", "manage"):
        ds = db.query(DeliveryStaff).filter(DeliveryStaff.user_id == current_user.id).first()
        if not ds or a.delivery_staff_id != ds.id:
            raise HTTPException(status_code=403, detail="You can only update your own assigned deliveries")

    prev = a.status
    if prev == payload.status:
        raise HTTPException(status_code=400, detail="Delivery is already in this status")
    if payload.status not in VALID_TRANSITIONS.get(prev, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status transition from {prev} to {payload.status}",
        )

    a.status = payload.status
    if payload.failure_reason:
        a.failure_reason = payload.failure_reason
    if payload.status == "DELIVERED":
        now_utc = datetime.now(timezone.utc)
        a.delivered_at = now_utc
        if a.order:
            a.order.status = "DELIVERED"
            if payload.collected_payment_method:
                a.order.payment_method = payload.collected_payment_method
                a.order.payment_status = "PAID"
                pay_row = db.query(Payment).filter(Payment.order_id == a.order.id).order_by(Payment.id.desc()).first()
                if pay_row:
                    pay_row.method = payload.collected_payment_method
                    pay_row.status = "PAID"
                    pay_row.verification_status = "VERIFIED"
                    pay_row.verified_by_id = current_user.id
                    pay_row.verified_at = now_utc
    elif payload.status == "OUT_FOR_DELIVERY" and a.order:
        a.order.status = "OUT_FOR_DELIVERY"
    elif payload.status == "CANCELLED" and a.order:
        a.order.status = "CANCELLED"

    db.add(
        DeliveryStatusHistory(
            assignment_id=a.id,
            previous_status=prev,
            new_status=payload.status,
            updated_by_id=current_user.id,
            notes=payload.notes,
            failure_reason=payload.failure_reason,
        )
    )
    db.commit()

    # Trigger AiSensy notification if template mapped
    tpl = DELIVERY_TEMPLATES.get(payload.status)
    if tpl and a.order and a.order.customer:
        await send_aisensy_template(
            db=db,
            recipient_number=a.order.customer.whatsapp_number,
            template_name=tpl,
            template_params=[a.order.customer.name, a.order.order_number, payload.status],
            order_id=a.order.id,
        )

    db.refresh(a)
    return _serialize_assignment(a)


# --- 5. Delivery Reports ---
@router.get("/reports")
def get_delivery_reports(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("delivery", "manage")),
):
    s_dt, e_dt = _parse_range("custom" if start_date else "30d", start_date, end_date)
    q = db.query(DeliveryAssignment).filter(
        DeliveryAssignment.assigned_at >= s_dt,
        DeliveryAssignment.assigned_at <= e_dt,
    )
    rows = q.options(
        joinedload(DeliveryAssignment.order),
        joinedload(DeliveryAssignment.zone),
        joinedload(DeliveryAssignment.delivery_staff),
    ).all()

    total = len(rows)
    completed = sum(1 for r in rows if r.status == "DELIVERED")
    failed = sum(1 for r in rows if r.status == "FAILED")
    total_charges = sum((r.order.delivery_charge_paise if r.order else 0) for r in rows if r.status == "DELIVERED")

    durations = [
        (r.delivered_at - r.assigned_at).total_seconds() / 60
        for r in rows
        if r.status == "DELIVERED" and r.delivered_at and r.assigned_at
    ]
    avg_minutes = round(sum(durations) / len(durations), 1) if durations else 0

    zone_map: dict[str, int] = {}
    staff_map: dict[str, dict] = {}
    for r in rows:
        z_name = r.zone.name if r.zone else "Unzoned"
        zone_map[z_name] = zone_map.get(z_name, 0) + 1
        s_name = r.delivery_staff.name if r.delivery_staff else "Unassigned"
        if s_name not in staff_map:
            staff_map[s_name] = {"staff_name": s_name, "total": 0, "completed": 0, "failed": 0}
        staff_map[s_name]["total"] += 1
        if r.status == "DELIVERED":
            staff_map[s_name]["completed"] += 1
        elif r.status == "FAILED":
            staff_map[s_name]["failed"] += 1

    return {
        "total_deliveries": total,
        "completed_deliveries": completed,
        "failed_deliveries": failed,
        "total_delivery_charges_paise": total_charges,
        "average_delivery_minutes": avg_minutes,
        "zone_breakdown": [{"zone_name": k, "count": v} for k, v in zone_map.items()],
        "staff_performance": list(staff_map.values()),
    }


@router.get("/reports/csv")
def export_delivery_csv(db: Session = Depends(get_db), _: User = Depends(require_permission("delivery", "export"))):
    rows = (
        db.query(DeliveryAssignment)
        .options(
            joinedload(DeliveryAssignment.order).joinedload(Order.customer),
            joinedload(DeliveryAssignment.zone),
            joinedload(DeliveryAssignment.delivery_staff),
        )
        .order_by(DeliveryAssignment.assigned_at.desc())
        .all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Order ID", "Customer", "Zone", "Delivery Boy", "Status", "Charge (INR)", "Assigned At"])
    for r in rows:
        writer.writerow(
            [
                r.order.order_number if r.order else r.order_id,
                r.order.customer.name if r.order and r.order.customer else "",
                r.zone.name if r.zone else "",
                r.delivery_staff.name if r.delivery_staff else "",
                r.status,
                f"{(r.order.delivery_charge_paise if r.order else 0) / 100:.2f}",
                r.assigned_at.isoformat(),
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mamta_delivery_report.csv"},
    )
