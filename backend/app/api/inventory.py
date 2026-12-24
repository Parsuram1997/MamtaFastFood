import csv
import io
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_permission
from app.core.config import settings as app_settings
from app.core.database import get_db
from app.models.auth import User
from app.models.inventory import (
    InventoryBatch,
    InventoryCategory,
    InventoryItem,
    InventorySettings,
    InventoryUnit,
    Purchase,
    PurchaseItem,
    Recipe,
    RecipeIngredient,
    StockAdjustment,
    StockAudit,
    StockAuditItem,
    StockMovement,
    Supplier,
    SupplierPayment,
    UnitConversion,
    WastageRecord,
)
from app.models.menu import Product, ProductVariant, apply_product_discount
from app.models.orders import Order, OrderItem
from app.services.inventory_service import (
    get_or_create_inventory_settings,
    get_unit_conversion_factor,
    record_stock_change,
    sync_menu_stock_from_inventory,
)

router = APIRouter(prefix="/api/inventory", tags=["inventory"])

UPLOAD_DIR = Path(app_settings.UPLOAD_DIR) / "inventory"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def utcnow():
    return datetime.now(timezone.utc)


def _parse_date(val: Optional[str], end_of_day: bool = False) -> Optional[datetime]:
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        if end_of_day and len(val) <= 10:
            dt = dt.replace(hour=23, minute=59, second=59, microsecond=999999)
        return dt
    except ValueError:
        return None


def _unit_map(db: Session, rid: int) -> dict[int, InventoryUnit]:
    return {u.id: u for u in db.query(InventoryUnit).filter(InventoryUnit.restaurant_id == rid).all()}


def _serialize_item(it: InventoryItem) -> dict:
    cur = float(it.current_stock or 0.0)
    min_s = float(it.min_stock or 0.0)
    avg_cost = int(it.average_cost_paise or it.purchase_price_paise or 0)
    stock_state = "OUT_OF_STOCK" if cur <= 0 else ("LOW_STOCK" if (min_s > 0 and cur <= min_s) else "IN_STOCK")
    return {
        "id": it.id,
        "name": it.name,
        "item_code": it.item_code,
        "category_id": it.category_id,
        "category_name": it.category.name if it.category else "Uncategorized",
        "image_url": it.image_url,
        "description": it.description,
        "base_unit_id": it.base_unit_id,
        "base_unit_name": it.base_unit.short_name if it.base_unit else it.unit,
        "purchase_unit_id": it.purchase_unit_id,
        "purchase_unit_name": it.purchase_unit.short_name if it.purchase_unit else it.unit,
        "conversion_factor": float(it.conversion_factor or 1.0),
        "purchase_price_paise": int(it.purchase_price_paise or 0),
        "average_cost_paise": avg_cost,
        "opening_stock": float(it.opening_stock or 0.0),
        "current_stock": cur,
        "min_stock": min_s,
        "max_stock": float(it.max_stock or 0.0),
        "reorder_level": float(it.reorder_level or 0.0),
        "preferred_supplier_id": it.preferred_supplier_id,
        "preferred_supplier_name": it.preferred_supplier.name if it.preferred_supplier else None,
        "expiry_tracking": bool(it.expiry_tracking),
        "status": it.status,
        "stock_state": stock_state,
        "stock_value_paise": int(round(max(0.0, cur) * avg_cost)),
        "updated_at": it.updated_at.isoformat() if it.updated_at else None,
        "created_at": it.created_at.isoformat() if it.created_at else None,
    }


# ---------------------------------------------------------------------------
# 1. DASHBOARD
# ---------------------------------------------------------------------------
@router.get("/dashboard")
def inventory_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("inventory", "view")),
):
    rid = current_user.restaurant_id or 1
    items = (
        db.query(InventoryItem)
        .options(joinedload(InventoryItem.category), joinedload(InventoryItem.base_unit))
        .filter(InventoryItem.restaurant_id == rid, InventoryItem.status == "ACTIVE")
        .all()
    )
    serialized_items = [_serialize_item(i) for i in items]
    low_stock = [i for i in serialized_items if i["stock_state"] == "LOW_STOCK"]
    out_of_stock = [i for i in serialized_items if i["stock_state"] == "OUT_OF_STOCK"]
    available = [i for i in serialized_items if i["current_stock"] > 0]
    total_val = sum(i["stock_value_paise"] for i in serialized_items)

    today_start = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    today_purchases = (
        db.query(Purchase)
        .filter(Purchase.restaurant_id == rid, Purchase.status != "CANCELLED", Purchase.purchase_date >= today_start)
        .all()
    )
    today_purchase_paise = sum(p.grand_total_paise for p in today_purchases)

    today_consumptions = (
        db.query(StockMovement)
        .filter(
            StockMovement.restaurant_id == rid,
            StockMovement.transaction_type == "ORDER_CONSUMPTION",
            StockMovement.created_at >= today_start,
        )
        .all()
    )
    today_consumption_paise = sum(m.cost_paise for m in today_consumptions)

    today_wastages = (
        db.query(WastageRecord)
        .filter(
            WastageRecord.restaurant_id == rid,
            WastageRecord.status == "APPROVED",
            WastageRecord.wastage_date >= today_start,
        )
        .all()
    )
    today_wastage_paise = sum(w.cost_paise for w in today_wastages)

    recent_purchases = (
        db.query(Purchase)
        .options(joinedload(Purchase.supplier))
        .filter(Purchase.restaurant_id == rid)
        .order_by(Purchase.id.desc())
        .limit(6)
        .all()
    )
    recent_movements = (
        db.query(StockMovement)
        .options(joinedload(StockMovement.item).joinedload(InventoryItem.base_unit), joinedload(StockMovement.performed_by))
        .filter(StockMovement.restaurant_id == rid)
        .order_by(StockMovement.id.desc())
        .limit(8)
        .all()
    )

    # 7-day consumption chart & most consumed ingredients
    seven_days_ago = today_start - timedelta(days=6)
    week_consumptions = (
        db.query(StockMovement)
        .options(joinedload(StockMovement.item).joinedload(InventoryItem.base_unit))
        .filter(
            StockMovement.restaurant_id == rid,
            StockMovement.transaction_type == "ORDER_CONSUMPTION",
            StockMovement.created_at >= seven_days_ago,
        )
        .all()
    )
    by_day: dict[str, int] = {}
    for i in range(7):
        d = (seven_days_ago + timedelta(days=i)).strftime("%d %b")
        by_day[d] = 0
    consumed_by_item: dict[int, dict] = {}
    for m in week_consumptions:
        if m.created_at:
            d = m.created_at.strftime("%d %b")
            if d in by_day:
                by_day[d] += int(m.cost_paise or 0)
        if m.item:
            entry = consumed_by_item.setdefault(
                m.item_id,
                {
                    "item_id": m.item_id,
                    "name": m.item.name,
                    "unit": m.item.base_unit.short_name if m.item.base_unit else m.item.unit,
                    "qty": 0.0,
                    "cost_paise": 0,
                },
            )
            entry["qty"] = round(entry["qty"] + float(m.stock_out or 0.0), 3)
            entry["cost_paise"] += int(m.cost_paise or 0)

    most_consumed = sorted(consumed_by_item.values(), key=lambda x: x["cost_paise"], reverse=True)[:6]

    val_by_cat: dict[str, int] = defaultdict(int)
    for i in serialized_items:
        val_by_cat[i["category_name"]] += i["stock_value_paise"]
    valuation_chart = sorted(
        [{"category": k, "value_paise": v} for k, v in val_by_cat.items()],
        key=lambda x: x["value_paise"],
        reverse=True,
    )

    return {
        "kpis": {
            "total_items": len(serialized_items),
            "total_stock_value_paise": total_val,
            "available_stock_count": len(available),
            "low_stock_count": len(low_stock),
            "out_of_stock_count": len(out_of_stock),
            "today_purchases_paise": today_purchase_paise,
            "today_consumption_paise": today_consumption_paise,
            "today_wastage_paise": today_wastage_paise,
        },
        "low_stock_alerts": low_stock[:10],
        "out_of_stock_items": out_of_stock[:10],
        "recent_purchases": [
            {
                "id": p.id,
                "invoice_number": p.invoice_number,
                "supplier_name": p.supplier.name if p.supplier else "-",
                "grand_total_paise": p.grand_total_paise,
                "status": p.status,
                "payment_status": p.payment_status,
                "purchase_date": p.purchase_date.isoformat() if p.purchase_date else None,
            }
            for p in recent_purchases
        ],
        "recent_movements": [
            {
                "id": m.id,
                "item_name": m.item.name if m.item else "-",
                "unit": m.item.base_unit.short_name if (m.item and m.item.base_unit) else "",
                "transaction_type": m.transaction_type,
                "stock_in": m.stock_in,
                "stock_out": m.stock_out,
                "new_balance": m.new_balance,
                "cost_paise": m.cost_paise,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in recent_movements
        ],
        "most_consumed": most_consumed,
        "consumption_chart": [{"date": k, "cost_paise": v} for k, v in by_day.items()],
        "valuation_chart": valuation_chart,
    }


# ---------------------------------------------------------------------------
# 2. CATEGORIES
# ---------------------------------------------------------------------------
class CategoryIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = None
    is_active: bool = True


@router.get("/categories")
def list_categories(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    cats = db.query(InventoryCategory).filter(InventoryCategory.restaurant_id == rid).order_by(InventoryCategory.name.asc()).all()
    counts = defaultdict(int)
    for it in db.query(InventoryItem).filter(InventoryItem.restaurant_id == rid, InventoryItem.status == "ACTIVE").all():
        if it.category_id:
            counts[it.category_id] += 1
    return [
        {
            "id": c.id,
            "name": c.name,
            "description": c.description,
            "is_active": c.is_active,
            "items_count": counts[c.id],
        }
        for c in cats
    ]


@router.post("/categories")
def create_category(payload: CategoryIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    c = InventoryCategory(restaurant_id=rid, name=payload.name.strip(), description=payload.description, is_active=payload.is_active)
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "name": c.name, "description": c.description, "is_active": c.is_active, "items_count": 0}


@router.put("/categories/{cat_id}")
def update_category(cat_id: int, payload: CategoryIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    c = db.query(InventoryCategory).filter(InventoryCategory.id == cat_id, InventoryCategory.restaurant_id == rid).first()
    if not c:
        raise HTTPException(404, "Category not found")
    c.name = payload.name.strip()
    c.description = payload.description
    c.is_active = payload.is_active
    db.commit()
    return {"id": c.id, "name": c.name, "description": c.description, "is_active": c.is_active}


@router.delete("/categories/{cat_id}")
def delete_category(cat_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "delete"))):
    rid = current_user.restaurant_id or 1
    c = db.query(InventoryCategory).filter(InventoryCategory.id == cat_id, InventoryCategory.restaurant_id == rid).first()
    if not c:
        raise HTTPException(404, "Category not found")
    if db.query(InventoryItem).filter(InventoryItem.category_id == cat_id).first():
        raise HTTPException(400, "Cannot delete category assigned to inventory items")
    db.delete(c)
    db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# 3. UNITS & CONVERSIONS
# ---------------------------------------------------------------------------
class UnitIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    short_name: str = Field(..., min_length=1, max_length=20)
    unit_type: str = "QUANTITY"
    is_base: bool = False


class ConversionIn(BaseModel):
    from_unit_id: int
    to_unit_id: int
    factor: float = Field(..., gt=0)


@router.get("/units")
def list_units(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    units = db.query(InventoryUnit).filter(InventoryUnit.restaurant_id == rid).order_by(InventoryUnit.unit_type.asc(), InventoryUnit.name.asc()).all()
    convs = (
        db.query(UnitConversion)
        .options(joinedload(UnitConversion.from_unit), joinedload(UnitConversion.to_unit))
        .filter(UnitConversion.restaurant_id == rid)
        .all()
    )
    return {
        "units": [
            {
                "id": u.id,
                "name": u.name,
                "short_name": u.short_name,
                "unit_type": u.unit_type,
                "is_base": u.is_base,
                "is_active": u.is_active,
            }
            for u in units
        ],
        "conversions": [
            {
                "id": cv.id,
                "from_unit_id": cv.from_unit_id,
                "from_unit_name": cv.from_unit.short_name if cv.from_unit else "-",
                "to_unit_id": cv.to_unit_id,
                "to_unit_name": cv.to_unit.short_name if cv.to_unit else "-",
                "factor": cv.factor,
            }
            for cv in convs
        ],
    }


@router.post("/units")
def create_unit(payload: UnitIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    u = InventoryUnit(
        restaurant_id=rid,
        name=payload.name.strip(),
        short_name=payload.short_name.strip(),
        unit_type=payload.unit_type,
        is_base=payload.is_base,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"id": u.id, "name": u.name, "short_name": u.short_name, "unit_type": u.unit_type, "is_base": u.is_base}


@router.delete("/units/{unit_id}")
def delete_unit(unit_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "delete"))):
    rid = current_user.restaurant_id or 1
    u = db.query(InventoryUnit).filter(InventoryUnit.id == unit_id, InventoryUnit.restaurant_id == rid).first()
    if not u:
        raise HTTPException(404, "Unit not found")
    db.delete(u)
    db.commit()
    return {"deleted": True}


@router.post("/conversions")
def create_conversion(payload: ConversionIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    if payload.from_unit_id == payload.to_unit_id:
        raise HTTPException(400, "From and To units must be different")
    existing = (
        db.query(UnitConversion)
        .filter(
            UnitConversion.restaurant_id == rid,
            UnitConversion.from_unit_id == payload.from_unit_id,
            UnitConversion.to_unit_id == payload.to_unit_id,
        )
        .first()
    )
    if existing:
        existing.factor = payload.factor
        db.commit()
        return {"id": existing.id, "factor": existing.factor}
    cv = UnitConversion(restaurant_id=rid, from_unit_id=payload.from_unit_id, to_unit_id=payload.to_unit_id, factor=payload.factor)
    db.add(cv)
    db.commit()
    db.refresh(cv)
    return {"id": cv.id, "factor": cv.factor}


@router.delete("/conversions/{conv_id}")
def delete_conversion(conv_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "delete"))):
    rid = current_user.restaurant_id or 1
    cv = db.query(UnitConversion).filter(UnitConversion.id == conv_id, UnitConversion.restaurant_id == rid).first()
    if not cv:
        raise HTTPException(404, "Conversion not found")
    db.delete(cv)
    db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# 4. INVENTORY ITEMS
# ---------------------------------------------------------------------------
class InventoryItemIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    item_code: Optional[str] = None
    category_id: Optional[int] = None
    description: Optional[str] = None
    base_unit_id: Optional[int] = None
    purchase_unit_id: Optional[int] = None
    conversion_factor: float = 1.0
    purchase_price_paise: int = 0
    opening_stock: float = 0.0
    min_stock: float = 0.0
    max_stock: float = 0.0
    reorder_level: float = 0.0
    preferred_supplier_id: Optional[int] = None
    expiry_tracking: bool = False
    status: str = "ACTIVE"


@router.get("/items")
def list_items(
    search: Optional[str] = Query(None),
    category_id: Optional[int] = Query(None),
    status: Optional[str] = Query("ACTIVE"),
    stock_filter: Optional[str] = Query(None),
    sort_by: str = Query("name"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("inventory", "view")),
):
    rid = current_user.restaurant_id or 1
    q = (
        db.query(InventoryItem)
        .options(
            joinedload(InventoryItem.category),
            joinedload(InventoryItem.base_unit),
            joinedload(InventoryItem.purchase_unit),
            joinedload(InventoryItem.preferred_supplier),
        )
        .filter(InventoryItem.restaurant_id == rid)
    )
    if status and status != "ALL":
        q = q.filter(InventoryItem.status == status)
    if category_id:
        q = q.filter(InventoryItem.category_id == category_id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((InventoryItem.name.ilike(like)) | (InventoryItem.item_code.ilike(like)))
    rows = [_serialize_item(i) for i in q.all()]
    if stock_filter == "LOW":
        rows = [r for r in rows if r["stock_state"] == "LOW_STOCK"]
    elif stock_filter == "OUT":
        rows = [r for r in rows if r["stock_state"] == "OUT_OF_STOCK"]

    if sort_by == "stock_asc":
        rows.sort(key=lambda r: r["current_stock"])
    elif sort_by == "stock_desc":
        rows.sort(key=lambda r: r["current_stock"], reverse=True)
    elif sort_by == "value_desc":
        rows.sort(key=lambda r: r["stock_value_paise"], reverse=True)
    else:
        rows.sort(key=lambda r: r["name"].lower())
    return rows


@router.post("/items")
def create_item(payload: InventoryItemIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    if db.query(InventoryItem).filter(InventoryItem.restaurant_id == rid, InventoryItem.name.ilike(payload.name.strip())).first():
        raise HTTPException(400, "An inventory item with this name already exists")
    u_map = _unit_map(db, rid)
    base_u = u_map.get(payload.base_unit_id) if payload.base_unit_id else None
    conv = payload.conversion_factor or get_unit_conversion_factor(db, rid, payload.purchase_unit_id, payload.base_unit_id)
    cost_per_base = int(round(payload.purchase_price_paise / max(conv, 0.0001))) if payload.purchase_price_paise > 0 else 0
    item_code = (payload.item_code or f"INV-{uuid.uuid4().hex[:6].upper()}").strip()

    it = InventoryItem(
        restaurant_id=rid,
        name=payload.name.strip(),
        item_code=item_code,
        category_id=payload.category_id,
        description=payload.description,
        base_unit_id=payload.base_unit_id,
        purchase_unit_id=payload.purchase_unit_id or payload.base_unit_id,
        conversion_factor=conv,
        purchase_price_paise=payload.purchase_price_paise,
        average_cost_paise=cost_per_base,
        opening_stock=payload.opening_stock,
        current_stock=0.0,
        min_stock=payload.min_stock,
        max_stock=payload.max_stock,
        reorder_level=payload.reorder_level,
        preferred_supplier_id=payload.preferred_supplier_id,
        expiry_tracking=payload.expiry_tracking,
        status=payload.status or "ACTIVE",
        unit=base_u.short_name if base_u else "PCS",
    )
    db.add(it)
    db.flush()

    if payload.opening_stock > 0:
        record_stock_change(
            db,
            rid,
            it,
            delta_base=payload.opening_stock,
            tx_type="OPENING_STOCK",
            cost_paise=int(round(payload.opening_stock * cost_per_base)),
            ref_type="ITEM",
            ref_id=str(it.id),
            user_id=current_user.id,
            notes="Initial opening stock",
        )
    db.commit()
    db.refresh(it)
    return _serialize_item(it)


@router.put("/items/{item_id}")
def update_item(item_id: int, payload: InventoryItemIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    it = db.query(InventoryItem).filter(InventoryItem.id == item_id, InventoryItem.restaurant_id == rid).first()
    if not it:
        raise HTTPException(404, "Item not found")
    u_map = _unit_map(db, rid)
    base_u = u_map.get(payload.base_unit_id) if payload.base_unit_id else None
    conv = payload.conversion_factor or get_unit_conversion_factor(db, rid, payload.purchase_unit_id, payload.base_unit_id)

    it.name = payload.name.strip()
    it.item_code = payload.item_code or it.item_code
    it.category_id = payload.category_id
    it.description = payload.description
    it.base_unit_id = payload.base_unit_id
    it.purchase_unit_id = payload.purchase_unit_id or payload.base_unit_id
    it.conversion_factor = conv
    it.purchase_price_paise = payload.purchase_price_paise
    if it.average_cost_paise == 0 and payload.purchase_price_paise > 0:
        it.average_cost_paise = int(round(payload.purchase_price_paise / max(conv, 0.0001)))
    it.min_stock = payload.min_stock
    it.max_stock = payload.max_stock
    it.reorder_level = payload.reorder_level
    it.preferred_supplier_id = payload.preferred_supplier_id
    it.expiry_tracking = payload.expiry_tracking
    it.status = payload.status or it.status
    if base_u:
        it.unit = base_u.short_name
    db.commit()
    db.refresh(it)
    return _serialize_item(it)


@router.patch("/items/{item_id}/archive")
def archive_item(item_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    it = db.query(InventoryItem).filter(InventoryItem.id == item_id, InventoryItem.restaurant_id == rid).first()
    if not it:
        raise HTTPException(404, "Item not found")
    it.status = "ACTIVE" if it.status == "ARCHIVED" else "ARCHIVED"
    db.commit()
    return _serialize_item(it)


@router.post("/items/{item_id}/image")
async def upload_item_image(item_id: int, file: UploadFile = File(...), db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    it = db.query(InventoryItem).filter(InventoryItem.id == item_id, InventoryItem.restaurant_id == rid).first()
    if not it:
        raise HTTPException(404, "Item not found")
    ext = Path(file.filename or "img.png").suffix.lower() or ".png"
    filename = f"item_{item_id}_{uuid.uuid4().hex[:8]}{ext}"
    with open(UPLOAD_DIR / filename, "wb") as f:
        f.write(await file.read())
    it.image_url = f"/uploads/inventory/{filename}"
    db.commit()
    return {"image_url": it.image_url}


@router.post("/items/import")
async def import_items_csv(file: UploadFile = File(...), db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    raw = (await file.read()).decode("utf-8-sig", errors="ignore")
    reader = csv.DictReader(io.StringIO(raw))
    cats = {c.name.lower(): c.id for c in db.query(InventoryCategory).filter(InventoryCategory.restaurant_id == rid).all()}
    units = {u.short_name.lower(): u for u in db.query(InventoryUnit).filter(InventoryUnit.restaurant_id == rid).all()}
    created = 0
    for row in reader:
        name = (row.get("Item Name") or row.get("name") or "").strip()
        if not name:
            continue
        if db.query(InventoryItem).filter(InventoryItem.restaurant_id == rid, InventoryItem.name.ilike(name)).first():
            continue
        cat_name = (row.get("Category") or row.get("category") or "Other").strip().lower()
        unit_short = (row.get("Base Unit") or row.get("unit") or "PCS").strip().lower()
        u_obj = units.get(unit_short) or units.get("pcs")
        opening = float(row.get("Opening Stock") or row.get("opening_stock") or 0)
        price_rs = float(row.get("Purchase Price") or row.get("purchase_price") or 0)
        min_s = float(row.get("Min Stock") or row.get("min_stock") or 0)
        price_paise = int(round(price_rs * 100))
        it = InventoryItem(
            restaurant_id=rid,
            name=name,
            item_code=(row.get("Item Code") or f"INV-{uuid.uuid4().hex[:6].upper()}").strip(),
            category_id=cats.get(cat_name),
            base_unit_id=u_obj.id if u_obj else None,
            purchase_unit_id=u_obj.id if u_obj else None,
            conversion_factor=1.0,
            purchase_price_paise=price_paise,
            average_cost_paise=price_paise,
            opening_stock=opening,
            current_stock=0.0,
            min_stock=min_s,
            unit=u_obj.short_name if u_obj else "PCS",
        )
        db.add(it)
        db.flush()
        if opening > 0:
            record_stock_change(db, rid, it, opening, "OPENING_STOCK", int(round(opening * price_paise)), "IMPORT", str(it.id), current_user.id, "Bulk CSV import")
        created += 1
    db.commit()
    return {"imported": created}


@router.get("/items/export")
def export_items_csv(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "export"))):
    rid = current_user.restaurant_id or 1
    items = db.query(InventoryItem).options(joinedload(InventoryItem.category), joinedload(InventoryItem.base_unit)).filter(InventoryItem.restaurant_id == rid).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Item Code", "Item Name", "Category", "Base Unit", "Current Stock", "Min Stock", "Avg Cost (INR)", "Stock Value (INR)", "Status"])
    for it in items:
        s = _serialize_item(it)
        w.writerow([s["item_code"], s["name"], s["category_name"], s["base_unit_name"], s["current_stock"], s["min_stock"], s["average_cost_paise"] / 100, s["stock_value_paise"] / 100, s["status"]])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=inventory_items.csv"})


# ---------------------------------------------------------------------------
# 5. SUPPLIERS
# ---------------------------------------------------------------------------
class SupplierIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    business_name: Optional[str] = None
    mobile_number: str = Field(..., min_length=6, max_length=25)
    whatsapp_number: Optional[str] = None
    address: Optional[str] = None
    gstin: Optional[str] = None
    opening_balance_paise: int = 0
    notes: Optional[str] = None


class SupplierPaymentIn(BaseModel):
    purchase_id: Optional[int] = None
    amount_paise: int = Field(..., gt=0)
    payment_method: str = "CASH"
    reference_no: Optional[str] = None
    notes: Optional[str] = None


@router.get("/suppliers")
def list_suppliers(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    sups = db.query(Supplier).filter(Supplier.restaurant_id == rid, Supplier.is_active.is_(True)).order_by(Supplier.name.asc()).all()
    purchases = db.query(Purchase).filter(Purchase.restaurant_id == rid, Purchase.status != "CANCELLED").all()
    payments = db.query(SupplierPayment).filter(SupplierPayment.restaurant_id == rid).all()
    pur_by_sup = defaultdict(int)
    paid_by_sup = defaultdict(int)
    cnt_by_sup = defaultdict(int)
    for p in purchases:
        pur_by_sup[p.supplier_id] += p.grand_total_paise
        paid_by_sup[p.supplier_id] += p.paid_amount_paise
        cnt_by_sup[p.supplier_id] += 1
    extra_paid = defaultdict(int)
    for pm in payments:
        if not pm.purchase_id:
            extra_paid[pm.supplier_id] += pm.amount_paise
    return [
        {
            "id": s.id,
            "name": s.name,
            "business_name": s.business_name,
            "mobile_number": s.mobile_number,
            "whatsapp_number": s.whatsapp_number,
            "address": s.address,
            "gstin": s.gstin,
            "opening_balance_paise": s.opening_balance_paise,
            "total_purchases_paise": pur_by_sup[s.id],
            "total_paid_paise": paid_by_sup[s.id] + extra_paid[s.id],
            "outstanding_paise": s.opening_balance_paise + pur_by_sup[s.id] - paid_by_sup[s.id] - extra_paid[s.id],
            "purchases_count": cnt_by_sup[s.id],
            "notes": s.notes,
        }
        for s in sups
    ]


@router.post("/suppliers")
def create_supplier(payload: SupplierIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    s = Supplier(restaurant_id=rid, **payload.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "name": s.name}


@router.put("/suppliers/{sup_id}")
def update_supplier(sup_id: int, payload: SupplierIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    s = db.query(Supplier).filter(Supplier.id == sup_id, Supplier.restaurant_id == rid).first()
    if not s:
        raise HTTPException(404, "Supplier not found")
    for k, v in payload.model_dump().items():
        setattr(s, k, v)
    db.commit()
    return {"id": s.id, "name": s.name}


@router.delete("/suppliers/{sup_id}")
def delete_supplier(sup_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "delete"))):
    rid = current_user.restaurant_id or 1
    s = db.query(Supplier).filter(Supplier.id == sup_id, Supplier.restaurant_id == rid).first()
    if not s:
        raise HTTPException(404, "Supplier not found")
    s.is_active = False
    db.commit()
    return {"deleted": True}


@router.get("/suppliers/{sup_id}/ledger")
def supplier_ledger(sup_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    s = db.query(Supplier).filter(Supplier.id == sup_id, Supplier.restaurant_id == rid).first()
    if not s:
        raise HTTPException(404, "Supplier not found")
    purchases = db.query(Purchase).filter(Purchase.restaurant_id == rid, Purchase.supplier_id == sup_id).order_by(Purchase.purchase_date.desc()).all()
    payments = db.query(SupplierPayment).filter(SupplierPayment.restaurant_id == rid, SupplierPayment.supplier_id == sup_id).order_by(SupplierPayment.payment_date.desc()).all()
    return {
        "supplier": {"id": s.id, "name": s.name, "business_name": s.business_name, "opening_balance_paise": s.opening_balance_paise},
        "purchases": [
            {
                "id": p.id,
                "invoice_number": p.invoice_number,
                "purchase_date": p.purchase_date.isoformat() if p.purchase_date else None,
                "grand_total_paise": p.grand_total_paise,
                "paid_amount_paise": p.paid_amount_paise,
                "balance_paise": p.balance_paise,
                "status": p.status,
                "payment_status": p.payment_status,
            }
            for p in purchases
        ],
        "payments": [
            {
                "id": pm.id,
                "purchase_id": pm.purchase_id,
                "amount_paise": pm.amount_paise,
                "payment_method": pm.payment_method,
                "payment_date": pm.payment_date.isoformat() if pm.payment_date else None,
                "reference_no": pm.reference_no,
                "notes": pm.notes,
            }
            for pm in payments
        ],
    }


@router.post("/suppliers/{sup_id}/payments")
def record_supplier_payment(sup_id: int, payload: SupplierPaymentIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    s = db.query(Supplier).filter(Supplier.id == sup_id, Supplier.restaurant_id == rid).first()
    if not s:
        raise HTTPException(404, "Supplier not found")
    if payload.purchase_id:
        p = db.query(Purchase).filter(Purchase.id == payload.purchase_id, Purchase.restaurant_id == rid).first()
        if not p:
            raise HTTPException(404, "Purchase not found")
        p.paid_amount_paise += payload.amount_paise
        p.balance_paise = max(0, p.grand_total_paise - p.paid_amount_paise)
        p.payment_status = "PAID" if p.balance_paise == 0 else "PARTIAL"
    pm = SupplierPayment(
        restaurant_id=rid,
        supplier_id=sup_id,
        purchase_id=payload.purchase_id,
        amount_paise=payload.amount_paise,
        payment_method=payload.payment_method,
        reference_no=payload.reference_no,
        notes=payload.notes,
        recorded_by_id=current_user.id,
    )
    db.add(pm)
    db.commit()
    return {"recorded": True, "id": pm.id}


# ---------------------------------------------------------------------------
# 6. PURCHASES
# ---------------------------------------------------------------------------
class PurchaseItemIn(BaseModel):
    item_id: int
    quantity: float = Field(..., gt=0)
    unit_id: Optional[int] = None
    rate_paise: int = Field(..., ge=0)
    discount_paise: int = 0
    gst_paise: int = 0
    expiry_date: Optional[str] = None


class PurchaseIn(BaseModel):
    supplier_id: int
    invoice_number: str = Field(..., min_length=1, max_length=80)
    purchase_date: Optional[str] = None
    discount_paise: int = 0
    gst_paise: int = 0
    additional_charges_paise: int = 0
    paid_amount_paise: int = 0
    payment_method: str = "CASH"
    mark_received: bool = True
    notes: Optional[str] = None
    items: List[PurchaseItemIn]


class PurchaseReturnIn(BaseModel):
    item_id: int
    return_quantity: float = Field(..., gt=0)
    notes: Optional[str] = None


def _apply_purchase_stock_in(db: Session, purchase: Purchase, user_id: int):
    if purchase.stock_received:
        return  # Prevent duplicate stock addition
    for pi in purchase.items:
        it = db.query(InventoryItem).filter(InventoryItem.id == pi.item_id).first()
        if not it:
            continue
        prev_stock = max(0.0, float(it.current_stock or 0.0))
        prev_avg = int(it.average_cost_paise or 0)
        added_base = float(pi.base_quantity or pi.quantity)
        unit_cost_base = int(round(pi.total_paise / max(added_base, 0.0001)))
        total_qty = prev_stock + added_base
        if total_qty > 0:
            it.average_cost_paise = int(round(((prev_stock * prev_avg) + pi.total_paise) / total_qty))
        it.purchase_price_paise = int(pi.rate_paise)

        record_stock_change(
            db,
            purchase.restaurant_id,
            it,
            delta_base=added_base,
            tx_type="PURCHASE_IN",
            cost_paise=pi.total_paise,
            ref_type="PURCHASE",
            ref_id=str(purchase.id),
            user_id=user_id,
            notes=f"Purchase #{purchase.invoice_number}",
        )
        db.add(
            InventoryBatch(
                restaurant_id=purchase.restaurant_id,
                item_id=it.id,
                purchase_id=purchase.id,
                batch_number=purchase.invoice_number,
                initial_qty=added_base,
                remaining_qty=added_base,
                cost_per_unit_paise=unit_cost_base,
                expiry_date=pi.expiry_date,
            )
        )
    purchase.stock_received = True
    purchase.status = "RECEIVED"
    purchase.received_at = utcnow()


@router.get("/purchases")
def list_purchases(
    status: Optional[str] = Query(None),
    supplier_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("inventory", "view")),
):
    rid = current_user.restaurant_id or 1
    q = (
        db.query(Purchase)
        .options(
            joinedload(Purchase.supplier),
            joinedload(Purchase.items).joinedload(PurchaseItem.item),
            joinedload(Purchase.items).joinedload(PurchaseItem.unit),
        )
        .filter(Purchase.restaurant_id == rid)
    )
    if status and status != "ALL":
        q = q.filter(Purchase.status == status)
    if supplier_id:
        q = q.filter(Purchase.supplier_id == supplier_id)
    rows = q.order_by(Purchase.id.desc()).all()
    return [
        {
            "id": p.id,
            "supplier_id": p.supplier_id,
            "supplier_name": p.supplier.name if p.supplier else "-",
            "invoice_number": p.invoice_number,
            "purchase_date": p.purchase_date.isoformat() if p.purchase_date else None,
            "status": p.status,
            "subtotal_paise": p.subtotal_paise,
            "discount_paise": p.discount_paise,
            "gst_paise": p.gst_paise,
            "additional_charges_paise": p.additional_charges_paise,
            "grand_total_paise": p.grand_total_paise,
            "paid_amount_paise": p.paid_amount_paise,
            "balance_paise": p.balance_paise,
            "payment_method": p.payment_method,
            "payment_status": p.payment_status,
            "stock_received": p.stock_received,
            "notes": p.notes,
            "items": [
                {
                    "id": pi.id,
                    "item_id": pi.item_id,
                    "item_name": pi.item.name if pi.item else "-",
                    "quantity": pi.quantity,
                    "unit_id": pi.unit_id,
                    "unit_name": pi.unit.short_name if pi.unit else (pi.item.unit if pi.item else ""),
                    "base_quantity": pi.base_quantity,
                    "rate_paise": pi.rate_paise,
                    "discount_paise": pi.discount_paise,
                    "gst_paise": pi.gst_paise,
                    "total_paise": pi.total_paise,
                    "returned_quantity": pi.returned_quantity,
                }
                for pi in p.items
            ],
        }
        for p in rows
    ]


@router.post("/purchases")
def create_purchase(payload: PurchaseIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    if not payload.items:
        raise HTTPException(400, "Add at least one item to purchase")
    sup = db.query(Supplier).filter(Supplier.id == payload.supplier_id, Supplier.restaurant_id == rid).first()
    if not sup:
        raise HTTPException(404, "Supplier not found")

    subtotal = 0
    item_gst_sum = 0
    p_items = []
    for row in payload.items:
        it = db.query(InventoryItem).filter(InventoryItem.id == row.item_id, InventoryItem.restaurant_id == rid).first()
        if not it:
            raise HTTPException(404, f"Inventory item #{row.item_id} not found")
        unit_id = row.unit_id or it.purchase_unit_id or it.base_unit_id
        factor = get_unit_conversion_factor(db, rid, unit_id, it.base_unit_id)
        if factor == 1.0 and unit_id == it.purchase_unit_id and it.conversion_factor > 1.0:
            factor = float(it.conversion_factor)
        base_qty = round(row.quantity * factor, 4)
        line_sub = int(round(row.quantity * row.rate_paise))
        line_tot = max(0, line_sub - row.discount_paise + row.gst_paise)
        subtotal += line_sub
        item_gst_sum += row.gst_paise
        p_items.append(
            PurchaseItem(
                item_id=it.id,
                quantity=row.quantity,
                unit_id=unit_id,
                unit_factor=factor,
                base_quantity=base_qty,
                rate_paise=row.rate_paise,
                discount_paise=row.discount_paise,
                gst_paise=row.gst_paise,
                total_paise=line_tot,
                expiry_date=_parse_date(row.expiry_date),
            )
        )

    total_gst = payload.gst_paise or item_gst_sum
    grand_total = max(0, subtotal - payload.discount_paise + total_gst + payload.additional_charges_paise)
    paid = min(payload.paid_amount_paise, grand_total)
    balance = max(0, grand_total - paid)
    pay_status = "PAID" if balance == 0 and grand_total > 0 else ("PARTIAL" if paid > 0 else "UNPAID")

    pur = Purchase(
        restaurant_id=rid,
        supplier_id=sup.id,
        invoice_number=payload.invoice_number.strip(),
        purchase_date=_parse_date(payload.purchase_date) or utcnow(),
        status="PENDING",
        subtotal_paise=subtotal,
        discount_paise=payload.discount_paise,
        gst_paise=total_gst,
        additional_charges_paise=payload.additional_charges_paise,
        grand_total_paise=grand_total,
        paid_amount_paise=paid,
        balance_paise=balance,
        payment_method=payload.payment_method,
        payment_status=pay_status,
        notes=payload.notes,
        created_by_id=current_user.id,
        items=p_items,
    )
    db.add(pur)
    db.flush()

    if paid > 0:
        db.add(
            SupplierPayment(
                restaurant_id=rid,
                supplier_id=sup.id,
                purchase_id=pur.id,
                amount_paise=paid,
                payment_method=payload.payment_method,
                reference_no=pur.invoice_number,
                notes="Initial payment at purchase",
                recorded_by_id=current_user.id,
            )
        )

    if payload.mark_received:
        _apply_purchase_stock_in(db, pur, current_user.id)

    db.commit()
    return {"id": pur.id, "status": pur.status, "grand_total_paise": pur.grand_total_paise}


@router.post("/purchases/{purchase_id}/receive")
def receive_purchase(purchase_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    pur = db.query(Purchase).options(joinedload(Purchase.items)).filter(Purchase.id == purchase_id, Purchase.restaurant_id == rid).first()
    if not pur:
        raise HTTPException(404, "Purchase not found")
    if pur.status == "CANCELLED":
        raise HTTPException(400, "Cancelled purchase cannot be received")
    if pur.stock_received:
        raise HTTPException(400, "Stock already received for this purchase")
    _apply_purchase_stock_in(db, pur, current_user.id)
    db.commit()
    return {"status": pur.status, "stock_received": True}


@router.post("/purchases/{purchase_id}/return")
def return_purchase_item(purchase_id: int, payload: PurchaseReturnIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    pur = db.query(Purchase).options(joinedload(Purchase.items)).filter(Purchase.id == purchase_id, Purchase.restaurant_id == rid).first()
    if not pur:
        raise HTTPException(404, "Purchase not found")
    pi = next((x for x in pur.items if x.item_id == payload.item_id), None)
    if not pi:
        raise HTTPException(404, "Item not in purchase")
    avail_to_return = float(pi.quantity) - float(pi.returned_quantity or 0.0)
    if payload.return_quantity > avail_to_return:
        raise HTTPException(400, f"Max returnable quantity is {avail_to_return}")
    base_ret = round(payload.return_quantity * float(pi.unit_factor or 1.0), 4)
    it = db.query(InventoryItem).filter(InventoryItem.id == pi.item_id).first()
    if pur.stock_received and it:
        try:
            record_stock_change(
                db,
                rid,
                it,
                delta_base=-base_ret,
                tx_type="PURCHASE_RETURN",
                cost_paise=int(round(payload.return_quantity * pi.rate_paise)),
                ref_type="PURCHASE",
                ref_id=str(pur.id),
                user_id=current_user.id,
                notes=payload.notes or f"Return from Purchase #{pur.invoice_number}",
            )
        except ValueError as e:
            raise HTTPException(400, str(e))
    pi.returned_quantity = round(float(pi.returned_quantity or 0.0) + payload.return_quantity, 4)
    pur.status = "RETURNED" if all(x.returned_quantity >= x.quantity for x in pur.items) else "PARTIAL_RETURN"
    db.commit()
    return {"status": pur.status}


@router.post("/purchases/{purchase_id}/cancel")
def cancel_purchase(purchase_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "delete"))):
    rid = current_user.restaurant_id or 1
    pur = db.query(Purchase).options(joinedload(Purchase.items)).filter(Purchase.id == purchase_id, Purchase.restaurant_id == rid).first()
    if not pur:
        raise HTTPException(404, "Purchase not found")
    if pur.status == "CANCELLED":
        return {"status": "CANCELLED"}
    if pur.stock_received:
        for pi in pur.items:
            rem_qty = float(pi.quantity) - float(pi.returned_quantity or 0.0)
            if rem_qty <= 0:
                continue
            it = db.query(InventoryItem).filter(InventoryItem.id == pi.item_id).first()
            if it:
                base_rem = round(rem_qty * float(pi.unit_factor or 1.0), 4)
                try:
                    record_stock_change(
                        db,
                        rid,
                        it,
                        delta_base=-base_rem,
                        tx_type="PURCHASE_RETURN",
                        cost_paise=int(round(rem_qty * pi.rate_paise)),
                        ref_type="PURCHASE",
                        ref_id=str(pur.id),
                        user_id=current_user.id,
                        notes=f"Purchase #{pur.invoice_number} cancelled reversal",
                    )
                except ValueError as e:
                    raise HTTPException(400, str(e))
    pur.status = "CANCELLED"
    pur.balance_paise = 0
    db.commit()
    return {"status": "CANCELLED"}


# ---------------------------------------------------------------------------
# 7. RECIPES
# ---------------------------------------------------------------------------
class RecipeIngredientIn(BaseModel):
    item_id: int
    quantity: float = Field(..., gt=0)
    unit_id: Optional[int] = None


class RecipeIn(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    yield_qty: float = Field(1.0, gt=0)
    expected_wastage_percent: float = Field(0.0, ge=0, le=90)
    notes: Optional[str] = None
    ingredients: List[RecipeIngredientIn]


def _serialize_recipe(db: Session, r: Recipe, rid: int) -> dict:
    selling_paise = 0
    variant_name = None
    if r.variant:
        selling_paise = apply_product_discount(r.variant.price_paise, r.variant.discount_percent)
        variant_name = r.variant.variant_name
    elif r.product:
        selling_paise = apply_product_discount(r.product.price_paise, r.product.discount_percent)

    total_cost_paise = 0
    ings_out = []
    for ing in r.ingredients:
        it = ing.item
        factor = float(ing.conversion_to_base or 1.0)
        base_qty = float(ing.quantity or 0.0) * factor
        unit_cost = int(it.average_cost_paise or it.purchase_price_paise or 0) if it else 0
        ing_cost = int(round(base_qty * unit_cost))
        total_cost_paise += ing_cost
        ings_out.append(
            {
                "id": ing.id,
                "item_id": ing.item_id,
                "item_name": it.name if it else "-",
                "quantity": ing.quantity,
                "unit_id": ing.unit_id,
                "unit_name": ing.unit.short_name if ing.unit else (it.unit if it else ""),
                "conversion_to_base": factor,
                "cost_paise": ing_cost,
            }
        )

    wastage_mult = 1.0 + (float(r.expected_wastage_percent or 0.0) / 100.0)
    effective_cost = int(round(total_cost_paise * wastage_mult))
    cost_per_serving = int(round(effective_cost / max(float(r.yield_qty or 1.0), 0.0001)))
    food_cost_pct = round((cost_per_serving / selling_paise) * 100, 1) if selling_paise > 0 else 0.0
    profit_margin_paise = selling_paise - cost_per_serving

    return {
        "id": r.id,
        "product_id": r.product_id,
        "product_name": r.product.name if r.product else "-",
        "variant_id": r.variant_id,
        "variant_name": variant_name,
        "yield_qty": r.yield_qty,
        "expected_wastage_percent": r.expected_wastage_percent,
        "notes": r.notes,
        "total_recipe_cost_paise": effective_cost,
        "cost_per_serving_paise": cost_per_serving,
        "selling_price_paise": selling_paise,
        "food_cost_percent": food_cost_pct,
        "profit_margin_paise": profit_margin_paise,
        "ingredients": ings_out,
    }


@router.get("/recipes/menu-items")
def list_menu_items_for_recipes(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    prods = db.query(Product).options(joinedload(Product.variants), joinedload(Product.category)).filter(Product.restaurant_id == rid).order_by(Product.name.asc()).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "category_name": p.category.name if p.category else "",
            "price_paise": apply_product_discount(p.price_paise, p.discount_percent),
            "variants": [
                {
                    "id": v.id,
                    "variant_name": v.variant_name,
                    "price_paise": apply_product_discount(v.price_paise, v.discount_percent),
                }
                for v in p.variants
                if v.is_enabled
            ],
        }
        for p in prods
    ]


@router.get("/recipes")
def list_recipes(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    recipes = (
        db.query(Recipe)
        .options(
            joinedload(Recipe.product),
            joinedload(Recipe.variant),
            joinedload(Recipe.ingredients).joinedload(RecipeIngredient.item),
            joinedload(Recipe.ingredients).joinedload(RecipeIngredient.unit),
        )
        .filter(Recipe.restaurant_id == rid, Recipe.is_active.is_(True))
        .order_by(Recipe.id.desc())
        .all()
    )
    return [_serialize_recipe(db, r, rid) for r in recipes]


@router.post("/recipes")
def create_or_update_recipe(payload: RecipeIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    if not payload.ingredients:
        raise HTTPException(400, "Add at least one ingredient")
    existing = (
        db.query(Recipe)
        .filter(
            Recipe.restaurant_id == rid,
            Recipe.product_id == payload.product_id,
            Recipe.variant_id == payload.variant_id,
        )
        .first()
    )
    if existing:
        r = existing
        r.yield_qty = payload.yield_qty
        r.expected_wastage_percent = payload.expected_wastage_percent
        r.notes = payload.notes
        r.is_active = True
        r.ingredients.clear()
        db.flush()
    else:
        r = Recipe(
            restaurant_id=rid,
            product_id=payload.product_id,
            variant_id=payload.variant_id,
            yield_qty=payload.yield_qty,
            expected_wastage_percent=payload.expected_wastage_percent,
            notes=payload.notes,
        )
        db.add(r)
        db.flush()

    for row in payload.ingredients:
        it = db.query(InventoryItem).filter(InventoryItem.id == row.item_id, InventoryItem.restaurant_id == rid).first()
        if not it:
            raise HTTPException(404, f"Ingredient #{row.item_id} not found")
        unit_id = row.unit_id or it.base_unit_id
        factor = get_unit_conversion_factor(db, rid, unit_id, it.base_unit_id)
        db.add(RecipeIngredient(recipe_id=r.id, item_id=it.id, quantity=row.quantity, unit_id=unit_id, conversion_to_base=factor))

    db.flush()
    sync_menu_stock_from_inventory(db, rid)
    db.commit()
    db.refresh(r)
    return _serialize_recipe(db, r, rid)


@router.delete("/recipes/{recipe_id}")
def delete_recipe(recipe_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "delete"))):
    rid = current_user.restaurant_id or 1
    r = db.query(Recipe).filter(Recipe.id == recipe_id, Recipe.restaurant_id == rid).first()
    if not r:
        raise HTTPException(404, "Recipe not found")
    db.delete(r)
    db.flush()
    sync_menu_stock_from_inventory(db, rid)
    db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# 8. STOCK MOVEMENTS
# ---------------------------------------------------------------------------
@router.get("/movements")
def list_movements(
    item_id: Optional[int] = Query(None),
    transaction_type: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    limit: int = Query(200, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("inventory", "view")),
):
    rid = current_user.restaurant_id or 1
    q = (
        db.query(StockMovement)
        .options(joinedload(StockMovement.item).joinedload(InventoryItem.base_unit), joinedload(StockMovement.performed_by))
        .filter(StockMovement.restaurant_id == rid)
    )
    if item_id:
        q = q.filter(StockMovement.item_id == item_id)
    if transaction_type and transaction_type != "ALL":
        q = q.filter(StockMovement.transaction_type == transaction_type)
    sd = _parse_date(start_date)
    ed = _parse_date(end_date, end_of_day=True)
    if sd:
        q = q.filter(StockMovement.created_at >= sd)
    if ed:
        q = q.filter(StockMovement.created_at <= ed)
    rows = q.order_by(StockMovement.id.desc()).limit(limit).all()
    return [
        {
            "id": m.id,
            "created_at": m.created_at.isoformat() if m.created_at else None,
            "item_id": m.item_id,
            "item_name": m.item.name if m.item else "-",
            "unit": m.item.base_unit.short_name if (m.item and m.item.base_unit) else "",
            "transaction_type": m.transaction_type,
            "stock_in": m.stock_in,
            "stock_out": m.stock_out,
            "previous_balance": m.previous_balance,
            "new_balance": m.new_balance,
            "cost_paise": m.cost_paise,
            "reference_type": m.reference_type,
            "reference_id": m.reference_id,
            "notes": m.notes,
            "performed_by": m.performed_by.full_name if m.performed_by else "System",
        }
        for m in rows
    ]


# ---------------------------------------------------------------------------
# 9. WASTAGE MANAGEMENT
# ---------------------------------------------------------------------------
class WastageIn(BaseModel):
    item_id: int
    quantity: float = Field(..., gt=0)
    unit_id: Optional[int] = None
    reason: str = "SPOILED"
    wastage_date: Optional[str] = None
    notes: Optional[str] = None


@router.get("/wastage")
def list_wastages(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    rows = (
        db.query(WastageRecord)
        .options(joinedload(WastageRecord.item).joinedload(InventoryItem.base_unit), joinedload(WastageRecord.unit), joinedload(WastageRecord.employee))
        .filter(WastageRecord.restaurant_id == rid)
        .order_by(WastageRecord.id.desc())
        .all()
    )
    return [
        {
            "id": w.id,
            "item_id": w.item_id,
            "item_name": w.item.name if w.item else "-",
            "quantity": w.quantity,
            "unit_name": w.unit.short_name if w.unit else (w.item.unit if w.item else ""),
            "base_quantity": w.base_quantity,
            "reason": w.reason,
            "wastage_date": w.wastage_date.isoformat() if w.wastage_date else None,
            "cost_paise": w.cost_paise,
            "employee_name": w.employee.full_name if w.employee else "System",
            "status": w.status,
            "notes": w.notes,
        }
        for w in rows
    ]


@router.post("/wastage")
def create_wastage(payload: WastageIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    it = db.query(InventoryItem).filter(InventoryItem.id == payload.item_id, InventoryItem.restaurant_id == rid).first()
    if not it:
        raise HTTPException(404, "Item not found")
    unit_id = payload.unit_id or it.base_unit_id
    factor = get_unit_conversion_factor(db, rid, unit_id, it.base_unit_id)
    base_qty = round(payload.quantity * factor, 4)
    cost = int(round(base_qty * int(it.average_cost_paise or it.purchase_price_paise or 0)))
    settings = get_or_create_inventory_settings(db, rid)
    needs_approval = settings.wastage_approval_required and current_user.role.name != "OWNER"

    w = WastageRecord(
        restaurant_id=rid,
        item_id=it.id,
        quantity=payload.quantity,
        unit_id=unit_id,
        base_quantity=base_qty,
        reason=payload.reason,
        wastage_date=_parse_date(payload.wastage_date) or utcnow(),
        cost_paise=cost,
        employee_id=current_user.id,
        status="PENDING" if needs_approval else "APPROVED",
        approved_by_id=None if needs_approval else current_user.id,
        notes=payload.notes,
    )
    db.add(w)
    db.flush()
    if not needs_approval:
        try:
            record_stock_change(db, rid, it, -base_qty, "WASTAGE", cost, "WASTAGE", str(w.id), current_user.id, f"{payload.reason}: {payload.notes or ''}")
        except ValueError as e:
            raise HTTPException(400, str(e))
    db.commit()
    return {"id": w.id, "status": w.status, "cost_paise": w.cost_paise}


@router.post("/wastage/{w_id}/approve")
def approve_wastage(w_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "approve"))):
    rid = current_user.restaurant_id or 1
    w = db.query(WastageRecord).filter(WastageRecord.id == w_id, WastageRecord.restaurant_id == rid).first()
    if not w or w.status != "PENDING":
        raise HTTPException(400, "Wastage record not pending")
    it = db.query(InventoryItem).filter(InventoryItem.id == w.item_id).first()
    try:
        record_stock_change(db, rid, it, -w.base_quantity, "WASTAGE", w.cost_paise, "WASTAGE", str(w.id), current_user.id, w.reason)
    except ValueError as e:
        raise HTTPException(400, str(e))
    w.status = "APPROVED"
    w.approved_by_id = current_user.id
    db.commit()
    return {"status": "APPROVED"}


# ---------------------------------------------------------------------------
# 10. STOCK ADJUSTMENT
# ---------------------------------------------------------------------------
class AdjustmentIn(BaseModel):
    item_id: int
    adjustment_type: str  # INCREASE, DECREASE, CORRECT, OPENING
    quantity: float = Field(..., ge=0)
    reason: str = Field(..., min_length=2)
    notes: Optional[str] = None


@router.get("/adjustments")
def list_adjustments(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    rows = (
        db.query(StockAdjustment)
        .options(joinedload(StockAdjustment.item).joinedload(InventoryItem.base_unit), joinedload(StockAdjustment.employee))
        .filter(StockAdjustment.restaurant_id == rid)
        .order_by(StockAdjustment.id.desc())
        .all()
    )
    return [
        {
            "id": a.id,
            "item_id": a.item_id,
            "item_name": a.item.name if a.item else "-",
            "unit": a.item.base_unit.short_name if (a.item and a.item.base_unit) else "",
            "adjustment_type": a.adjustment_type,
            "previous_stock": a.previous_stock,
            "new_stock": a.new_stock,
            "difference": a.difference,
            "reason": a.reason,
            "employee_name": a.employee.full_name if a.employee else "System",
            "status": a.status,
            "adjustment_date": a.adjustment_date.isoformat() if a.adjustment_date else None,
            "notes": a.notes,
        }
        for a in rows
    ]


@router.post("/adjustments")
def create_adjustment(payload: AdjustmentIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    it = db.query(InventoryItem).filter(InventoryItem.id == payload.item_id, InventoryItem.restaurant_id == rid).first()
    if not it:
        raise HTTPException(404, "Item not found")
    prev = float(it.current_stock or 0.0)
    if payload.adjustment_type == "INCREASE":
        diff = payload.quantity
    elif payload.adjustment_type == "DECREASE":
        diff = -payload.quantity
    elif payload.adjustment_type == "OPENING":
        diff = payload.quantity
        it.opening_stock = payload.quantity
    else:  # CORRECT
        diff = payload.quantity - prev
    new_val = round(prev + diff, 4)

    settings = get_or_create_inventory_settings(db, rid)
    needs_approval = settings.adjustment_approval_required and current_user.role.name != "OWNER"

    adj = StockAdjustment(
        restaurant_id=rid,
        item_id=it.id,
        adjustment_type=payload.adjustment_type,
        previous_stock=prev,
        new_stock=new_val,
        difference=round(diff, 4),
        reason=payload.reason,
        employee_id=current_user.id,
        status="PENDING" if needs_approval else "APPROVED",
        approved_by_id=None if needs_approval else current_user.id,
        notes=payload.notes,
    )
    db.add(adj)
    db.flush()

    if not needs_approval and diff != 0:
        tx = "OPENING_STOCK" if payload.adjustment_type == "OPENING" else "MANUAL_ADJUSTMENT"
        cost = int(round(abs(diff) * int(it.average_cost_paise or it.purchase_price_paise or 0)))
        try:
            record_stock_change(db, rid, it, diff, tx, cost, "ADJUSTMENT", str(adj.id), current_user.id, f"{payload.reason}: {payload.notes or ''}")
        except ValueError as e:
            raise HTTPException(400, str(e))
    db.commit()
    return {"id": adj.id, "status": adj.status, "new_stock": adj.new_stock}


@router.post("/adjustments/{adj_id}/approve")
def approve_adjustment(adj_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "approve"))):
    rid = current_user.restaurant_id or 1
    adj = db.query(StockAdjustment).filter(StockAdjustment.id == adj_id, StockAdjustment.restaurant_id == rid).first()
    if not adj or adj.status != "PENDING":
        raise HTTPException(400, "Adjustment not pending")
    it = db.query(InventoryItem).filter(InventoryItem.id == adj.item_id).first()
    if adj.difference != 0:
        tx = "OPENING_STOCK" if adj.adjustment_type == "OPENING" else "MANUAL_ADJUSTMENT"
        cost = int(round(abs(adj.difference) * int(it.average_cost_paise or it.purchase_price_paise or 0)))
        try:
            record_stock_change(db, rid, it, adj.difference, tx, cost, "ADJUSTMENT", str(adj.id), current_user.id, adj.reason)
        except ValueError as e:
            raise HTTPException(400, str(e))
    adj.status = "APPROVED"
    adj.approved_by_id = current_user.id
    db.commit()
    return {"status": "APPROVED"}


# ---------------------------------------------------------------------------
# 11. STOCK AUDIT
# ---------------------------------------------------------------------------
class AuditItemIn(BaseModel):
    item_id: int
    physical_stock: float
    notes: Optional[str] = None


class AuditCreateIn(BaseModel):
    item_ids: Optional[List[int]] = None
    notes: Optional[str] = None


class AuditUpdateIn(BaseModel):
    notes: Optional[str] = None
    items: List[AuditItemIn]


@router.get("/audits")
def list_audits(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    rid = current_user.restaurant_id or 1
    audits = (
        db.query(StockAudit)
        .options(joinedload(StockAudit.items).joinedload(StockAuditItem.item).joinedload(InventoryItem.base_unit))
        .filter(StockAudit.restaurant_id == rid)
        .order_by(StockAudit.id.desc())
        .all()
    )
    return [
        {
            "id": a.id,
            "audit_number": a.audit_number,
            "audit_date": a.audit_date.isoformat() if a.audit_date else None,
            "status": a.status,
            "notes": a.notes,
            "items": [
                {
                    "id": ai.id,
                    "item_id": ai.item_id,
                    "item_name": ai.item.name if ai.item else "-",
                    "unit": ai.item.base_unit.short_name if (ai.item and ai.item.base_unit) else "",
                    "system_stock": ai.system_stock,
                    "physical_stock": ai.physical_stock,
                    "difference": ai.difference,
                    "notes": ai.notes,
                }
                for ai in a.items
            ],
        }
        for a in audits
    ]


@router.post("/audits")
def start_audit(payload: AuditCreateIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "create"))):
    rid = current_user.restaurant_id or 1
    q = db.query(InventoryItem).filter(InventoryItem.restaurant_id == rid, InventoryItem.status == "ACTIVE")
    if payload.item_ids:
        q = q.filter(InventoryItem.id.in_(payload.item_ids))
    items = q.order_by(InventoryItem.name.asc()).all()
    if not items:
        raise HTTPException(400, "No active inventory items found for audit")
    audit = StockAudit(
        restaurant_id=rid,
        audit_number=f"AUD-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}",
        status="DRAFT",
        notes=payload.notes,
        created_by_id=current_user.id,
    )
    db.add(audit)
    db.flush()
    for it in items:
        cur = float(it.current_stock or 0.0)
        db.add(StockAuditItem(audit_id=audit.id, item_id=it.id, system_stock=cur, physical_stock=cur, difference=0.0))
    db.commit()
    return {"id": audit.id, "audit_number": audit.audit_number}


@router.put("/audits/{audit_id}")
def update_audit(audit_id: int, payload: AuditUpdateIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    audit = db.query(StockAudit).options(joinedload(StockAudit.items)).filter(StockAudit.id == audit_id, StockAudit.restaurant_id == rid).first()
    if not audit or audit.status not in ("DRAFT", "SUBMITTED"):
        raise HTTPException(400, "Audit cannot be edited")
    audit.notes = payload.notes
    by_item = {ai.item_id: ai for ai in audit.items}
    for row in payload.items:
        if row.item_id in by_item:
            ai = by_item[row.item_id]
            ai.physical_stock = row.physical_stock
            ai.difference = round(row.physical_stock - ai.system_stock, 4)
            ai.notes = row.notes
    db.commit()
    return {"updated": True}


@router.post("/audits/{audit_id}/submit")
def submit_audit(audit_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "edit"))):
    rid = current_user.restaurant_id or 1
    audit = db.query(StockAudit).filter(StockAudit.id == audit_id, StockAudit.restaurant_id == rid).first()
    if not audit or audit.status != "DRAFT":
        raise HTTPException(400, "Only DRAFT audit can be submitted")
    audit.status = "SUBMITTED"
    db.commit()
    return {"status": "SUBMITTED"}


@router.post("/audits/{audit_id}/approve")
def approve_audit(audit_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "approve"))):
    rid = current_user.restaurant_id or 1
    audit = db.query(StockAudit).options(joinedload(StockAudit.items)).filter(StockAudit.id == audit_id, StockAudit.restaurant_id == rid).first()
    if not audit or audit.status not in ("DRAFT", "SUBMITTED"):
        raise HTTPException(400, "Audit already finalized")
    for ai in audit.items:
        it = db.query(InventoryItem).filter(InventoryItem.id == ai.item_id).first()
        if not it:
            continue
        diff = round(float(ai.physical_stock) - float(it.current_stock or 0.0), 4)
        if diff != 0:
            cost = int(round(abs(diff) * int(it.average_cost_paise or it.purchase_price_paise or 0)))
            record_stock_change(db, rid, it, diff, "MANUAL_ADJUSTMENT", cost, "AUDIT", str(audit.id), current_user.id, f"Stock Audit {audit.audit_number}")
    audit.status = "APPROVED"
    audit.approved_by_id = current_user.id
    db.commit()
    return {"status": "APPROVED"}


# ---------------------------------------------------------------------------
# 12. INVENTORY REPORTS
# ---------------------------------------------------------------------------
@router.get("/reports/{report_type}")
def get_inventory_report(
    report_type: str,
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("inventory", "view")),
):
    rid = current_user.restaurant_id or 1
    sd = _parse_date(start_date)
    ed = _parse_date(end_date, end_of_day=True)

    if report_type in ("current-stock", "valuation", "low-stock"):
        items = db.query(InventoryItem).options(joinedload(InventoryItem.category), joinedload(InventoryItem.base_unit)).filter(InventoryItem.restaurant_id == rid, InventoryItem.status == "ACTIVE").all()
        rows = [_serialize_item(i) for i in items]
        if report_type == "low-stock":
            rows = [r for r in rows if r["stock_state"] in ("LOW_STOCK", "OUT_OF_STOCK")]
        return {"report": report_type, "rows": rows}

    if report_type == "purchases":
        q = db.query(Purchase).options(joinedload(Purchase.supplier)).filter(Purchase.restaurant_id == rid)
        if sd:
            q = q.filter(Purchase.purchase_date >= sd)
        if ed:
            q = q.filter(Purchase.purchase_date <= ed)
        return {
            "report": report_type,
            "rows": [
                {
                    "invoice_number": p.invoice_number,
                    "supplier_name": p.supplier.name if p.supplier else "-",
                    "purchase_date": p.purchase_date.isoformat() if p.purchase_date else None,
                    "grand_total_paise": p.grand_total_paise,
                    "paid_amount_paise": p.paid_amount_paise,
                    "balance_paise": p.balance_paise,
                    "status": p.status,
                }
                for p in q.order_by(Purchase.purchase_date.desc()).all()
            ],
        }

    if report_type == "supplier-ledger":
        return {"report": report_type, "rows": list_suppliers(db=db, current_user=current_user)}

    if report_type == "ingredient-consumption":
        q = db.query(StockMovement).options(joinedload(StockMovement.item).joinedload(InventoryItem.base_unit)).filter(StockMovement.restaurant_id == rid, StockMovement.transaction_type == "ORDER_CONSUMPTION")
        if sd:
            q = q.filter(StockMovement.created_at >= sd)
        if ed:
            q = q.filter(StockMovement.created_at <= ed)
        agg: dict[int, dict] = {}
        for m in q.all():
            if not m.item:
                continue
            row = agg.setdefault(m.item_id, {"item_name": m.item.name, "unit": m.item.base_unit.short_name if m.item.base_unit else m.item.unit, "total_consumed": 0.0, "total_cost_paise": 0})
            row["total_consumed"] = round(row["total_consumed"] + float(m.stock_out or 0.0), 3)
            row["total_cost_paise"] += int(m.cost_paise or 0)
        return {"report": report_type, "rows": sorted(agg.values(), key=lambda x: x["total_cost_paise"], reverse=True)}

    if report_type == "menu-consumption":
        q = db.query(OrderItem).join(Order).filter(Order.restaurant_id == rid, Order.status.notin_(["CANCELLED", "REJECTED"]))
        if sd:
            q = q.filter(Order.created_at >= sd)
        if ed:
            q = q.filter(Order.created_at <= ed)
        agg: dict[int, dict] = {}
        for oi in q.all():
            row = agg.setdefault(oi.product_id, {"product_name": oi.product_name, "qty_sold": 0, "revenue_paise": 0})
            row["qty_sold"] += int(oi.quantity or 0)
            row["revenue_paise"] += int(oi.total_price_paise or 0)
        return {"report": report_type, "rows": sorted(agg.values(), key=lambda x: x["qty_sold"], reverse=True)}

    if report_type == "wastage":
        q = db.query(WastageRecord).options(joinedload(WastageRecord.item).joinedload(InventoryItem.base_unit)).filter(WastageRecord.restaurant_id == rid)
        if sd:
            q = q.filter(WastageRecord.wastage_date >= sd)
        if ed:
            q = q.filter(WastageRecord.wastage_date <= ed)
        return {
            "report": report_type,
            "rows": [
                {
                    "item_name": w.item.name if w.item else "-",
                    "quantity": w.base_quantity,
                    "unit": w.item.base_unit.short_name if (w.item and w.item.base_unit) else "",
                    "reason": w.reason,
                    "cost_paise": w.cost_paise,
                    "wastage_date": w.wastage_date.isoformat() if w.wastage_date else None,
                    "status": w.status,
                }
                for w in q.order_by(WastageRecord.wastage_date.desc()).all()
            ],
        }

    if report_type == "adjustments":
        return {"report": report_type, "rows": list_adjustments(db=db, current_user=current_user)}

    if report_type == "movements":
        return {"report": report_type, "rows": list_movements(start_date=start_date, end_date=end_date, limit=500, db=db, current_user=current_user)}

    if report_type == "food-cost":
        return {"report": report_type, "rows": list_recipes(db=db, current_user=current_user)}

    raise HTTPException(404, "Unknown report type")


# ---------------------------------------------------------------------------
# 13. INVENTORY SETTINGS
# ---------------------------------------------------------------------------
class InventorySettingsIn(BaseModel):
    auto_deduction_enabled: bool = True
    deduction_stage: str = "PREPARING"
    allow_negative_stock: bool = False
    stock_reservation_enabled: bool = False
    low_stock_alerts_enabled: bool = True
    purchase_approval_required: bool = False
    adjustment_approval_required: bool = False
    wastage_approval_required: bool = False
    expiry_tracking_enabled: bool = True
    default_costing_method: str = "AVERAGE"


@router.get("/settings")
def get_inv_settings(db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "view"))):
    s = get_or_create_inventory_settings(db, current_user.restaurant_id or 1)
    return {
        "auto_deduction_enabled": s.auto_deduction_enabled,
        "deduction_stage": s.deduction_stage,
        "allow_negative_stock": s.allow_negative_stock,
        "stock_reservation_enabled": s.stock_reservation_enabled,
        "low_stock_alerts_enabled": s.low_stock_alerts_enabled,
        "purchase_approval_required": s.purchase_approval_required,
        "adjustment_approval_required": s.adjustment_approval_required,
        "wastage_approval_required": s.wastage_approval_required,
        "expiry_tracking_enabled": s.expiry_tracking_enabled,
        "default_costing_method": s.default_costing_method,
    }


@router.put("/settings")
def update_inv_settings(payload: InventorySettingsIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("inventory", "manage"))):
    s = get_or_create_inventory_settings(db, current_user.restaurant_id or 1)
    for k, v in payload.model_dump().items():
        setattr(s, k, v)
    db.commit()
    return payload.model_dump()
