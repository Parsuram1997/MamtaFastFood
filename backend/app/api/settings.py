import json
import os
import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import require_permission, require_staff_or_owner
from app.core.database import get_db
from app.models.auth import User
from app.models.orders import DeliveryZone
from app.models.settings import BusinessHour, RestaurantSettings

router = APIRouter(prefix="/api/settings", tags=["Business Settings"])

from app.core.config import settings as app_settings

UPLOAD_DIR = Path(app_settings.UPLOAD_DIR) / "branding"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_NOTIFY_PREFS = {
    "new_order": True,
    "order_accepted": True,
    "order_rejected": True,
    "food_preparing": True,
    "ready_for_pickup": True,
    "out_for_delivery": True,
    "order_delivered": True,
    "payment_received": True,
}


class BusinessHourItem(BaseModel):
    day_of_week: str
    open_time: str
    close_time: str
    is_closed: bool

    model_config = {"from_attributes": True}


class SettingsOut(BaseModel):
    restaurant_name: str
    owner_name: Optional[str] = None
    tagline: str
    logo_url: Optional[str] = None
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    business_email: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    google_maps_url: Optional[str] = None
    description: Optional[str] = None

    is_open: bool
    computed_is_open: bool = True
    weekly_closing_day: Optional[str] = None
    temporary_closed: bool = False
    vacation_mode: bool = False
    holiday_message: Optional[str] = None

    delivery_enabled: bool
    pickup_enabled: bool
    default_delivery_charge_paise: int
    min_order_amount_paise: int
    free_delivery_above_paise: int = 0
    estimated_delivery_minutes: int = 30
    max_delivery_distance_km: int = 10
    delivery_instructions: Optional[str] = None

    order_acceptance_mode: str = "MANUAL"
    max_pending_orders: int = 50
    estimated_prep_minutes: int
    allow_preorders: bool = False
    allow_orders_when_closed: bool = False
    cancellation_policy: Optional[str] = None

    cod_enabled: bool = True
    cop_enabled: bool = True
    upi_enabled: bool = True
    upi_id: Optional[str] = None
    upi_qr_url: Optional[str] = None
    payment_instructions: Optional[str] = None
    payment_verification_mode: str = "MANUAL"

    notify_preferences: Dict[str, bool] = DEFAULT_NOTIFY_PREFS

    currency: str = "INR"
    currency_symbol: str = "₹"
    timezone: str = "Asia/Kolkata"
    date_format: str = "DD/MM/YYYY"
    time_format: str = "12h"
    default_language: str = "en"
    tax_enabled: bool = False
    tax_rate_percent: int = 0
    tax_inclusive: bool = False
    gst_number: Optional[str] = None
    invoice_prefix: str = "INV"
    order_id_prefix: str = "MFF"

    business_hours: List[BusinessHourItem] = []


class SettingsUpdateIn(BaseModel):
    restaurant_name: Optional[str] = None
    owner_name: Optional[str] = None
    tagline: Optional[str] = None
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    business_email: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    google_maps_url: Optional[str] = None
    description: Optional[str] = None

    is_open: Optional[bool] = None
    weekly_closing_day: Optional[str] = None
    temporary_closed: Optional[bool] = None
    vacation_mode: Optional[bool] = None
    holiday_message: Optional[str] = None

    delivery_enabled: Optional[bool] = None
    pickup_enabled: Optional[bool] = None
    default_delivery_charge_paise: Optional[int] = None
    min_order_amount_paise: Optional[int] = None
    free_delivery_above_paise: Optional[int] = None
    estimated_delivery_minutes: Optional[int] = None
    max_delivery_distance_km: Optional[int] = None
    delivery_instructions: Optional[str] = None

    order_acceptance_mode: Optional[str] = None
    max_pending_orders: Optional[int] = None
    estimated_prep_minutes: Optional[int] = None
    allow_preorders: Optional[bool] = None
    allow_orders_when_closed: Optional[bool] = None
    cancellation_policy: Optional[str] = None

    cod_enabled: Optional[bool] = None
    cop_enabled: Optional[bool] = None
    upi_enabled: Optional[bool] = None
    upi_id: Optional[str] = None
    payment_instructions: Optional[str] = None
    payment_verification_mode: Optional[str] = None

    notify_preferences: Optional[Dict[str, bool]] = None

    currency: Optional[str] = None
    currency_symbol: Optional[str] = None
    timezone: Optional[str] = None
    date_format: Optional[str] = None
    time_format: Optional[str] = None
    default_language: Optional[str] = None
    tax_enabled: Optional[bool] = None
    tax_rate_percent: Optional[int] = None
    tax_inclusive: Optional[bool] = None
    gst_number: Optional[str] = None
    invoice_prefix: Optional[str] = None
    order_id_prefix: Optional[str] = None

    business_hours: Optional[List[BusinessHourItem]] = None


def _compute_is_open(row: RestaurantSettings, hours: List[BusinessHour]) -> bool:
    if not row.is_open or row.temporary_closed or row.vacation_mode:
        return False
    try:
        tz = ZoneInfo(row.timezone or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")
    now_local = datetime.now(tz)
    day_name = now_local.strftime("%A")
    if row.weekly_closing_day and row.weekly_closing_day.lower() == day_name.lower():
        return False
    bh = next((h for h in hours if h.day_of_week.lower() == day_name.lower()), None)
    if bh:
        if bh.is_closed:
            return False
        cur_hhmm = now_local.strftime("%H:%M")
        return bh.open_time <= cur_hhmm <= bh.close_time
    return True


def _serialize_settings(db: Session, row: RestaurantSettings) -> SettingsOut:
    hours = (
        db.query(BusinessHour)
        .filter(BusinessHour.restaurant_id == row.restaurant_id)
        .order_by(BusinessHour.id)
        .all()
    )
    prefs = DEFAULT_NOTIFY_PREFS.copy()
    if row.notify_preferences_json:
        try:
            prefs.update(json.loads(row.notify_preferences_json))
        except Exception:
            pass
    data = {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name != "updated_at" and c.name != "id"}
    data["notify_preferences"] = prefs
    data["computed_is_open"] = _compute_is_open(row, hours)
    data["business_hours"] = [BusinessHourItem.model_validate(h) for h in hours]
    return SettingsOut(**data)


@router.get("/public-brand")
def get_public_brand(slug: Optional[str] = None, db: Session = Depends(get_db)):
    row = None
    if slug:
        from app.models.auth import Restaurant

        rest = db.query(Restaurant).filter(Restaurant.slug == slug.strip().lower()).first()
        if rest:
            row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rest.id).first()
    if not row:
        row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == 1).first() or db.query(RestaurantSettings).first()
    return {
        "restaurant_name": row.restaurant_name if row else "Mamta's Fastfood",
        "tagline": row.tagline if row else "Har Bite Mein Swad!",
        "logo_url": row.logo_url if row else None,
    }


@router.get("", response_model=SettingsOut)
def get_settings(db: Session = Depends(get_db), current_user: User = Depends(require_staff_or_owner)):
    rid = current_user.restaurant_id
    row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rid).first()
    if not row:
        row = RestaurantSettings(restaurant_id=rid)
        db.add(row)
        db.commit()
        db.refresh(row)
    return _serialize_settings(db, row)


@router.put("", response_model=SettingsOut)
def update_settings(
    payload: SettingsUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("settings", "edit")),
):
    rid = current_user.restaurant_id
    row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rid).first()
    if not row:
        row = RestaurantSettings(restaurant_id=rid)
        db.add(row)

    prev_default_charge = row.default_delivery_charge_paise
    data = payload.model_dump(exclude_unset=True, exclude={"business_hours", "notify_preferences"})
    for k, v in data.items():
        setattr(row, k, v)

    if (
        payload.default_delivery_charge_paise is not None
        and prev_default_charge != row.default_delivery_charge_paise
    ):
        for z in db.query(DeliveryZone).filter(DeliveryZone.restaurant_id == rid).all():
            if z.delivery_charge_paise in (prev_default_charge, 2000):
                z.delivery_charge_paise = row.default_delivery_charge_paise

    if payload.notify_preferences is not None:
        row.notify_preferences_json = json.dumps(payload.notify_preferences)

    if row.delivery_instructions:
        if row.max_delivery_distance_km is not None:
            row.delivery_instructions = re.sub(
                r"(within a\s+)\d+(\s*KM radius)",
                rf"\g<1>{int(row.max_delivery_distance_km)}\g<2>",
                row.delivery_instructions,
                flags=re.IGNORECASE,
            )
        if row.free_delivery_above_paise is not None:
            row.delivery_instructions = re.sub(
                r"(orders above\s*₹)\d+",
                rf"\g<1>{int(row.free_delivery_above_paise // 100)}",
                row.delivery_instructions,
                flags=re.IGNORECASE,
            )

    if payload.business_hours is not None:
        for bh_in in payload.business_hours:
            bh = (
                db.query(BusinessHour)
                .filter(BusinessHour.restaurant_id == rid, BusinessHour.day_of_week == bh_in.day_of_week)
                .first()
            )
            if bh:
                bh.open_time = bh_in.open_time
                bh.close_time = bh_in.close_time
                bh.is_closed = bh_in.is_closed

    db.commit()
    db.refresh(row)
    return _serialize_settings(db, row)


@router.post("/logo", response_model=SettingsOut)
def upload_logo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("settings", "edit")),
):
    rid = current_user.restaurant_id
    ext = os.path.splitext(file.filename or "")[1].lower() or ".png"
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Unsupported image format")
    filename = f"logo_{rid}_{uuid.uuid4().hex[:8]}{ext}"
    with open(UPLOAD_DIR / filename, "wb") as f:
        f.write(file.file.read())
    row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rid).first()
    if not row:
        row = RestaurantSettings(restaurant_id=rid)
        db.add(row)
    row.logo_url = f"/uploads/branding/{filename}"
    db.commit()
    db.refresh(row)
    return _serialize_settings(db, row)


@router.delete("/logo", response_model=SettingsOut)
def remove_logo(db: Session = Depends(get_db), current_user: User = Depends(require_permission("settings", "edit"))):
    rid = current_user.restaurant_id
    row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rid).first()
    if row:
        row.logo_url = None
        db.commit()
        db.refresh(row)
    return _serialize_settings(db, row)


@router.post("/upi-qr", response_model=SettingsOut)
def upload_upi_qr(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("settings", "edit")),
):
    rid = current_user.restaurant_id
    ext = os.path.splitext(file.filename or "")[1].lower() or ".png"
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Unsupported image format")
    filename = f"upi_qr_{rid}_{uuid.uuid4().hex[:8]}{ext}"
    with open(UPLOAD_DIR / filename, "wb") as f:
        f.write(file.file.read())
    row = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == rid).first()
    if not row:
        row = RestaurantSettings(restaurant_id=rid)
        db.add(row)
    row.upi_qr_url = f"/uploads/branding/{filename}"
    db.commit()
    db.refresh(row)
    return _serialize_settings(db, row)
