import re
import uuid
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.settings import _compute_is_open
from app.core.database import get_db
from app.models.auth import Restaurant
from app.models.menu import Category, Product, ProductAddon, ProductVariant, apply_product_discount
from app.models.orders import Customer, CustomerAddress, DeliveryAssignment, DeliveryZone, Order, OrderItem, OrderStatusHistory, Payment
from app.models.settings import BusinessHour, RestaurantSettings
from app.models.tables import DiningTable, TableKOT, TableSession

router = APIRouter(prefix="/api/public", tags=["Public Storefront"])


class CheckoutItemIn(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    addon_ids: List[int] = Field(default_factory=list)
    quantity: int = Field(..., ge=1, le=50)


class PublicCheckoutIn(BaseModel):
    idempotency_key: str = Field(..., min_length=6, max_length=80)
    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_phone: str = Field(..., min_length=8, max_length=20)
    order_type: str = Field("DELIVERY", pattern="^(DELIVERY|PICKUP|DINE_IN)$")
    table_number: Optional[str] = None
    guests_count: int = Field(1, ge=1, le=30)
    zone_id: Optional[int] = None
    delivery_address: Optional[str] = None
    landmark: Optional[str] = None
    payment_method: str = Field("COD", pattern="^(COD|UPI|ONLINE)$")
    notes: Optional[str] = None
    items: List[CheckoutItemIn] = Field(..., min_length=1)


@router.get("/{slug}/store")
def get_public_store(slug: str, db: Session = Depends(get_db)):
    restaurant = db.query(Restaurant).filter(Restaurant.slug == slug, Restaurant.is_active.is_(True)).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    settings = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == restaurant.id).first()
    hours = db.query(BusinessHour).order_by(BusinessHour.day_of_week).all()
    categories = (
        db.query(Category)
        .filter(Category.restaurant_id == restaurant.id, Category.is_active.is_(True))
        .order_by(Category.sort_order.asc(), Category.id.asc())
        .all()
    )
    products = (
        db.query(Product)
        .options(joinedload(Product.variants), joinedload(Product.addons))
        .filter(
            Product.restaurant_id == restaurant.id,
            Product.is_available.is_(True),
        )
        .order_by(Product.id.asc())
        .all()
    )
    zones = db.query(DeliveryZone).filter(DeliveryZone.is_active.is_(True)).order_by(DeliveryZone.name.asc()).all()

    return {
        "restaurant": {
            "id": restaurant.id,
            "name": settings.restaurant_name if settings else restaurant.name,
            "slug": restaurant.slug,
            "tagline": settings.tagline if settings else "Fresh & Delicious!",
            "logo_url": settings.logo_url if settings else None,
            "banner_url": restaurant.banner_url,
            "phone": settings.phone_number if settings else None,
            "whatsapp": settings.whatsapp_number if settings else None,
            "address": settings.address if settings else None,
            "is_open": _compute_is_open(settings, hours) if settings else True,
            "holiday_message": settings.holiday_message if settings else None,
            "delivery_enabled": bool(settings.delivery_enabled) if settings else True,
            "pickup_enabled": bool(settings.pickup_enabled) if settings else True,
            "delivery_charge_paise": settings.default_delivery_charge_paise if settings else 0,
            "min_order_paise": settings.min_order_amount_paise if settings else 0,
            "free_delivery_above_paise": settings.free_delivery_above_paise if settings else 0,
            "cod_enabled": bool(settings.cod_enabled) if settings else True,
            "upi_enabled": bool(settings.upi_enabled) if settings else True,
            "upi_id": settings.upi_id if settings else None,
            "tax_enabled": bool(settings.tax_enabled) if settings else False,
            "tax_rate_percent": settings.tax_rate_percent if settings else 0,
            "tax_inclusive": bool(settings.tax_inclusive) if settings else False,
            "gst_number": settings.gst_number if settings else None,
            "delivery_instructions": (
                re.sub(
                    r"(orders above\s*₹)\d+",
                    rf"\g<1>{int((settings.free_delivery_above_paise or 0) // 100)}",
                    re.sub(
                        r"(within a\s+)\d+(\s*KM radius)",
                        rf"\g<1>{int(settings.max_delivery_distance_km or 5)}\g<2>",
                        settings.delivery_instructions,
                        flags=re.IGNORECASE,
                    ),
                    flags=re.IGNORECASE,
                )
                if settings and settings.delivery_instructions
                else None
            ),
            "payment_instructions": settings.payment_instructions if settings else None,
        },
        "categories": [{"id": c.id, "name": c.name, "description": c.description} for c in categories],
        "products": [
            {
                "id": p.id,
                "category_id": p.category_id,
                "name": p.name,
                "description": p.short_description or p.description,
                "food_type": p.food_type,
                "price_paise": p.price_paise,
                "discount_percent": p.discount_percent or 0,
                "image_url": p.image_url,
                "preparation_time": p.preparation_time,
                "in_stock": bool(p.in_stock),
                "variants": [
                    {
                        "id": v.id,
                        "variant_name": v.variant_name,
                        "price_paise": v.price_paise,
                        "discount_percent": v.discount_percent or 0,
                    }
                    for v in p.variants
                    if v.is_enabled
                ],
                "addons": [
                    {
                        "id": a.id,
                        "name": a.name,
                        "price_paise": a.price_paise,
                    }
                    for a in p.addons
                    if a.is_available
                ],
            }
            for p in products
        ],
        "delivery_zones": [
            {
                "id": z.id,
                "name": z.name,
                "delivery_charge_paise": z.delivery_charge_paise,
                "min_order_paise": z.min_order_paise,
                "estimated_minutes": z.estimated_minutes,
            }
            for z in zones
        ],
    }


@router.post("/{slug}/checkout", status_code=status.HTTP_201_CREATED)
def public_checkout(slug: str, payload: PublicCheckoutIn, db: Session = Depends(get_db)):
    restaurant = db.query(Restaurant).filter(Restaurant.slug == slug, Restaurant.is_active.is_(True)).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    # Idempotency check to prevent duplicate orders
    existing = (
        db.query(Order)
        .filter(Order.restaurant_id == restaurant.id, Order.idempotency_key == payload.idempotency_key)
        .first()
    )
    if existing:
        return {
            "order_number": existing.order_number,
            "status": existing.status,
            "total_paise": existing.grand_total_paise,
            "duplicate_prevented": True,
        }

    if payload.order_type == "DELIVERY" and not payload.zone_id and not (payload.delivery_address or "").strip():
        raise HTTPException(status_code=400, detail="Delivery zone or address is required for delivery orders")

    settings = db.query(RestaurantSettings).filter(RestaurantSettings.restaurant_id == restaurant.id).first()
    if settings:
        hours = db.query(BusinessHour).order_by(BusinessHour.day_of_week).all()
        if not _compute_is_open(settings, hours):
            raise HTTPException(status_code=400, detail="Restaurant is currently closed")

    # Find or create customer scoped to this restaurant
    phone_clean = payload.customer_phone.strip()
    customer = (
        db.query(Customer)
        .filter(Customer.restaurant_id == restaurant.id, Customer.whatsapp_number == phone_clean)
        .first()
    )
    if not customer:
        customer = Customer(
            restaurant_id=restaurant.id,
            name=payload.customer_name.strip(),
            whatsapp_number=phone_clean,
        )
        db.add(customer)
        db.flush()

    if payload.order_type == "DELIVERY":
        addr_text = (payload.delivery_address or "").strip()
        if addr_text and not db.query(CustomerAddress).filter(CustomerAddress.customer_id == customer.id).first():
            db.add(CustomerAddress(customer_id=customer.id, address_line=addr_text, landmark=payload.landmark, is_default=True))

    # Server-side price calculation
    subtotal_paise = 0
    order_items: list[OrderItem] = []

    for item_in in payload.items:
        prod = (
            db.query(Product)
            .filter(
                Product.id == item_in.product_id,
                Product.restaurant_id == restaurant.id,
                Product.is_available.is_(True),
            )
            .first()
        )
        if not prod:
            raise HTTPException(status_code=400, detail=f"Product {item_in.product_id} is unavailable")
        if not prod.in_stock:
            raise HTTPException(status_code=400, detail=f"'{prod.name}' is currently Out of Stock")

        unit_price = prod.price_paise
        effective_discount = prod.discount_percent or 0
        variant_name = None
        if item_in.variant_id:
            variant = (
                db.query(ProductVariant)
                .filter(
                    ProductVariant.id == item_in.variant_id,
                    ProductVariant.product_id == prod.id,
                    ProductVariant.is_enabled.is_(True),
                )
                .first()
            )
            if not variant:
                raise HTTPException(status_code=400, detail="Invalid product variant")
            unit_price = variant.price_paise
            if (variant.discount_percent or 0) > 0:
                effective_discount = variant.discount_percent
            variant_name = variant.variant_name

        addon_total = 0
        if item_in.addon_ids:
            addons = (
                db.query(ProductAddon)
                .filter(
                    ProductAddon.id.in_(item_in.addon_ids),
                    ProductAddon.product_id == prod.id,
                    ProductAddon.is_available.is_(True),
                )
                .all()
            )
            addon_total = sum(a.price_paise for a in addons)

        final_unit = apply_product_discount(unit_price, effective_discount) + addon_total
        line_total = final_unit * item_in.quantity
        subtotal_paise += line_total

        order_items.append(
            OrderItem(
                product_id=prod.id,
                variant_id=item_in.variant_id,
                variant_name=variant_name,
                product_name=prod.name,
                quantity=item_in.quantity,
                unit_price_paise=final_unit,
                total_price_paise=line_total,
            )
        )

    min_order_paise = (settings.min_order_amount_paise if settings else 0) if payload.order_type == "DELIVERY" else 0
    if payload.order_type == "DELIVERY" and min_order_paise > 0 and subtotal_paise < min_order_paise:
        raise HTTPException(status_code=400, detail=f"Minimum order amount for delivery is ₹{min_order_paise // 100}")

    delivery_fee = (settings.default_delivery_charge_paise if settings else 0) if payload.order_type == "DELIVERY" else 0
    zone_landmark = payload.landmark
    if payload.order_type == "DELIVERY" and payload.zone_id:
        zone = db.query(DeliveryZone).filter(DeliveryZone.id == payload.zone_id, DeliveryZone.is_active.is_(True)).first()
        if not zone:
            raise HTTPException(status_code=400, detail="Selected delivery zone is unavailable")
        delivery_fee = zone.delivery_charge_paise
        zone_landmark = zone.name if not zone_landmark else f"{zone.name} ({zone_landmark})"
    free_above = settings.free_delivery_above_paise if settings else 0
    if payload.order_type == "DELIVERY" and free_above > 0 and subtotal_paise >= free_above:
        delivery_fee = 0
    gst_paise = (
        round(subtotal_paise * (settings.tax_rate_percent or 0) / 100)
        if settings and settings.tax_enabled and not settings.tax_inclusive and (settings.tax_rate_percent or 0) > 0
        else 0
    )
    total_paise = subtotal_paise + delivery_fee + gst_paise

    prefix = (settings.order_id_prefix if settings and settings.order_id_prefix else "MFF").strip()
    order_number = f"{prefix}-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"

    table_obj = None
    session_obj = None
    if payload.order_type == "DINE_IN" or payload.table_number:
        t_num = (payload.table_number or "").strip().upper()
        table_obj = db.query(DiningTable).filter(DiningTable.restaurant_id == restaurant.id, DiningTable.table_number == t_num).first()
        if not table_obj:
            raise HTTPException(status_code=404, detail=f"Table {t_num} not found")
        active_sessions = (
            db.query(TableSession)
            .filter(TableSession.table_id == table_obj.id, TableSession.status.in_(["ACTIVE", "BILL_PENDING"]))
            .all()
        )
        if active_sessions:
            if not table_obj.allow_seat_sharing:
                raise HTTPException(
                    status_code=400,
                    detail=f"Table {t_num} is currently occupied. Please ask staff or scan another table.",
                )
            occupied_seats = sum(s.guests_count for s in active_sessions)
            free_seats = max(0, table_obj.capacity - occupied_seats)
            if free_seats <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"All seats at Table {t_num} are currently full.",
                )
            if payload.guests_count > free_seats:
                raise HTTPException(
                    status_code=400,
                    detail=f"Only {free_seats} seat(s) free at Table {t_num}.",
                )
        elif payload.guests_count > table_obj.capacity:
            raise HTTPException(
                status_code=400,
                detail=f"Table {t_num} has maximum {table_obj.capacity} seats.",
            )
        # Create an independent session for this QR order so bills never mix
        session_obj = TableSession(restaurant_id=restaurant.id, table_id=table_obj.id, guests_count=payload.guests_count, status="ACTIVE")
        db.add(session_obj)
        db.flush()
        table_obj.status = "OCCUPIED"

    order = Order(
        restaurant_id=restaurant.id,
        order_number=order_number,
        idempotency_key=payload.idempotency_key,
        customer_id=customer.id,
        table_id=table_obj.id if table_obj else None,
        session_id=session_obj.id if session_obj else None,
        fulfillment_type="DINE_IN" if table_obj else payload.order_type,
        delivery_address=f"Table {table_obj.table_number} ({table_obj.section})" if table_obj else payload.delivery_address,
        delivery_landmark=zone_landmark,
        status="NEW",
        source="DINE_IN" if table_obj else "WEB",
        payment_method="CASH" if payload.payment_method == "COD" else payload.payment_method,
        payment_status="PENDING",
        subtotal_paise=subtotal_paise,
        delivery_charge_paise=delivery_fee,
        grand_total_paise=total_paise,
        notes=payload.notes,
        items=order_items,
    )
    db.add(order)
    db.flush()

    if table_obj and session_obj:
        kot_num = f"KOT-{db.query(TableKOT).count() + 101}"
        kot = TableKOT(restaurant_id=restaurant.id, session_id=session_obj.id, order_id=order.id, kot_number=kot_num, status="NEW")
        db.add(kot)
        db.flush()
        order.kot_id = kot.id

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            previous_status=None,
            new_status="NEW",
            notes="Placed via public online ordering website",
        )
    )
    db.add(
        Payment(
            order_id=order.id,
            amount_paise=total_paise,
            method="CASH" if payload.payment_method == "COD" else payload.payment_method,
            status="PENDING",
            verification_status="PENDING_VERIFICATION",
        )
    )
    from app.services.inventory_service import process_order_inventory_on_status
    process_order_inventory_on_status(db, order, "NEW", "NEW", None)
    db.commit()
    db.refresh(order)

    return {
        "order_number": order.order_number,
        "status": order.status,
        "subtotal_paise": order.subtotal_paise,
        "delivery_charge_paise": order.delivery_charge_paise,
        "total_paise": order.grand_total_paise,
        "duplicate_prevented": False,
    }


@router.get("/{slug}/orders/{order_number}")
def track_public_order(slug: str, order_number: str, db: Session = Depends(get_db)):
    restaurant = db.query(Restaurant).filter(Restaurant.slug == slug, Restaurant.is_active.is_(True)).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history))
        .filter(Order.restaurant_id == restaurant.id, Order.order_number == order_number)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    assignment = (
        db.query(DeliveryAssignment)
        .options(joinedload(DeliveryAssignment.delivery_staff))
        .filter(DeliveryAssignment.order_id == order.id)
        .first()
    )

    return {
        "order_number": order.order_number,
        "status": order.status,
        "order_type": order.fulfillment_type,
        "delivery_boy_name": assignment.delivery_staff.name if assignment and assignment.delivery_staff else None,
        "delivery_boy_phone": assignment.delivery_staff.mobile_number if assignment and assignment.delivery_staff else None,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "subtotal_paise": order.subtotal_paise,
        "delivery_charge_paise": order.delivery_charge_paise,
        "total_paise": order.grand_total_paise,
        "created_at": order.created_at,
        "items": [
            {
                "product_name": i.product_name,
                "variant_name": i.variant_name,
                "quantity": i.quantity,
                "line_total_paise": i.total_price_paise,
            }
            for i in order.items
        ],
        "history": [
            {"status": h.new_status, "created_at": h.created_at, "notes": h.notes}
            for h in order.status_history
        ],
    }


class PublicCancelIn(BaseModel):
    customer_phone: Optional[str] = None
    reason: Optional[str] = "Cancelled by customer"


@router.post("/{slug}/orders/{order_number}/cancel")
def cancel_public_order(slug: str, order_number: str, payload: PublicCancelIn, db: Session = Depends(get_db)):
    restaurant = db.query(Restaurant).filter(Restaurant.slug == slug, Restaurant.is_active.is_(True)).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    order = (
        db.query(Order)
        .options(joinedload(Order.customer))
        .filter(Order.restaurant_id == restaurant.id, Order.order_number == order_number)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if payload.customer_phone and order.customer and order.customer.whatsapp_number != payload.customer_phone.strip():
        raise HTTPException(status_code=403, detail="Phone number does not match order")

    if order.status not in ("NEW", "ACCEPTED"):
        raise HTTPException(
            status_code=400,
            detail=f"Order cannot be cancelled now (current status: {order.status})",
        )

    prev = order.status
    order.status = "CANCELLED"
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            previous_status=prev,
            new_status="CANCELLED",
            notes=payload.reason or "Cancelled by customer via website",
        )
    )
    db.commit()
    return {"order_number": order.order_number, "status": order.status, "message": "Order cancelled successfully"}
