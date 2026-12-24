import re
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.api.deps import has_permission, require_any_permission
from app.core.database import get_db
from app.core.events import broadcaster
from app.models.auth import User
from app.models.menu import Product, ProductVariant
from app.models.orders import (
    Customer,
    CustomerAddress,
    DeliveryAssignment,
    DeliveryStaff,
    Order,
    OrderItem,
    OrderStatusHistory,
    Payment,
)
from app.models.settings import RestaurantSettings, WhatsAppIntegration
from app.services.aisensy import notify_order_status
from app.schemas.orders import (
    AiSensyOrderWebhookIn,
    OrderItemOut,
    OrderOut,
    OrderStatusHistoryOut,
    OrderStatusUpdateIn,
)

router = APIRouter(tags=["Orders & Webhooks"])


def _to_order_out(o: Order) -> OrderOut:
    return OrderOut(
        id=o.id,
        order_number=o.order_number,
        source=o.source,
        fulfillment_type=o.fulfillment_type,
        delivery_address=o.delivery_address,
        delivery_landmark=o.delivery_landmark,
        status=o.status,
        subtotal_paise=o.subtotal_paise,
        delivery_charge_paise=o.delivery_charge_paise,
        grand_total_paise=o.grand_total_paise,
        payment_method=o.payment_method,
        payment_status=o.payment_status,
        notes=o.notes,
        customer_id=o.customer_id,
        customer_name=o.customer.name if o.customer else "Customer",
        whatsapp_number=o.customer.whatsapp_number if o.customer else "",
        created_at=o.created_at,
        items=[
            OrderItemOut(
                id=i.id,
                product_id=i.product_id,
                variant_id=i.variant_id,
                variant_name=i.variant_name,
                product_name=i.product_name,
                product_image_url=i.product.image_url if getattr(i, "product", None) else None,
                quantity=i.quantity,
                unit_price_paise=i.unit_price_paise,
                total_price_paise=i.total_price_paise,
            )
            for i in o.items
        ],
        status_history=[OrderStatusHistoryOut.model_validate(h) for h in o.status_history],
    )


@router.post("/api/webhooks/aisensy/order", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
async def aisensy_order_webhook(
    payload: AiSensyOrderWebhookIn,
    x_webhook_secret: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    # Verify webhook secret if configured
    wa_cfg = db.query(WhatsAppIntegration).first()
    if wa_cfg and wa_cfg.webhook_secret_encrypted:
        if x_webhook_secret != wa_cfg.webhook_secret_encrypted:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook secret")

    # Duplicate check
    existing = db.query(Order).filter(Order.external_event_id == payload.event_id).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Duplicate order event")

    # Upsert customer using normalized WhatsApp number
    phone = re.sub(r"[^0-9]", "", payload.whatsapp_number.strip())
    customer = db.query(Customer).filter(Customer.whatsapp_number == phone).first()
    now = datetime.now(timezone.utc)
    if not customer:
        customer = Customer(name=payload.customer_name.strip(), whatsapp_number=phone)
        db.add(customer)
        db.flush()
    else:
        customer.name = payload.customer_name.strip()

    if payload.fulfillment_type == "DELIVERY" and payload.delivery_address:
        db.add(
            CustomerAddress(
                customer_id=customer.id,
                address_line=payload.delivery_address.strip(),
                landmark=payload.delivery_landmark,
                is_default=True,
            )
        )

    # Calculate totals from DB prices
    subtotal_paise = 0
    order_items: list[OrderItem] = []
    for item_in in payload.items:
        prod = db.query(Product).filter(Product.id == item_in.product_id).first()
        if not prod or not prod.is_available or not prod.in_stock:
            raise HTTPException(
                status_code=400,
                detail=f"Product ID {item_in.product_id} is unavailable or out of stock",
            )

        variant = None
        if item_in.variant_id is not None:
            variant = (
                db.query(ProductVariant)
                .filter(
                    ProductVariant.id == item_in.variant_id,
                    ProductVariant.product_id == prod.id,
                    ProductVariant.is_enabled == True,  # noqa: E712
                )
                .first()
            )
            if not variant:
                raise HTTPException(status_code=400, detail=f"Variant ID {item_in.variant_id} is unavailable")
        elif item_in.variant_name:
            variant = (
                db.query(ProductVariant)
                .filter(
                    ProductVariant.product_id == prod.id,
                    ProductVariant.variant_name == item_in.variant_name.strip(),
                    ProductVariant.is_enabled == True,  # noqa: E712
                )
                .first()
            )
            if not variant:
                raise HTTPException(status_code=400, detail=f"Variant '{item_in.variant_name}' is unavailable")
        else:
            variant = (
                db.query(ProductVariant)
                .filter(ProductVariant.product_id == prod.id, ProductVariant.is_enabled == True)  # noqa: E712
                .order_by(ProductVariant.sort_order, ProductVariant.id)
                .first()
            )

        unit_price = variant.price_paise if variant else prod.price_paise
        v_id = variant.id if variant else None
        v_name = variant.variant_name if variant else None

        line_total = unit_price * item_in.quantity
        subtotal_paise += line_total
        order_items.append(
            OrderItem(
                product_id=prod.id,
                variant_id=v_id,
                variant_name=v_name,
                product_name=prod.name,
                quantity=item_in.quantity,
                unit_price_paise=unit_price,
                total_price_paise=line_total,
            )
        )

    settings_row = db.query(RestaurantSettings).first()
    delivery_charge_paise = (
        (settings_row.default_delivery_charge_paise if settings_row else 2000)
        if payload.fulfillment_type == "DELIVERY"
        else 0
    )
    grand_total_paise = subtotal_paise + delivery_charge_paise

    order_number = f"MFF-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    order = Order(
        order_number=order_number,
        external_event_id=payload.event_id,
        customer_id=customer.id,
        source="WHATSAPP",
        fulfillment_type=payload.fulfillment_type,
        delivery_address=payload.delivery_address,
        delivery_landmark=payload.delivery_landmark,
        status="NEW",
        subtotal_paise=subtotal_paise,
        delivery_charge_paise=delivery_charge_paise,
        grand_total_paise=grand_total_paise,
        payment_method=payload.payment_method,
        payment_status="PENDING",
        notes=payload.notes,
        items=order_items,
    )
    db.add(order)
    db.flush()

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            previous_status=None,
            new_status="NEW",
            notes="Order received via AiSensy WhatsApp Flow",
        )
    )
    db.add(
        Payment(
            order_id=order.id,
            amount_paise=grand_total_paise,
            method=payload.payment_method,
            status="PENDING",
        )
    )

    customer.total_orders += 1
    customer.total_spent_paise += grand_total_paise
    customer.last_order_at = now

    db.commit()
    order = (
        db.query(Order)
        .options(
            joinedload(Order.customer),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(Order.id == order.id)
        .first()
    )
    out = _to_order_out(order)
    await broadcaster.publish("new_order", out.model_dump(mode="json"))
    return out


@router.get("/api/orders", response_model=List[OrderOut])
def list_orders(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_permission(("orders", "view"), ("kitchen", "view"))),
):
    q = db.query(Order).options(
        joinedload(Order.customer),
        joinedload(Order.items),
        joinedload(Order.status_history),
    )
    if current_user.role.name == "DELIVERY_BOY" and not has_permission(current_user, "orders", "manage"):
        ds = db.query(DeliveryStaff).filter(DeliveryStaff.user_id == current_user.id).first()
        if not ds:
            return []
        assigned_order_ids = [
            r[0] for r in db.query(DeliveryAssignment.order_id).filter(DeliveryAssignment.delivery_staff_id == ds.id).all()
        ]
        if not assigned_order_ids:
            return []
        q = q.filter(Order.id.in_(assigned_order_ids))
    elif current_user.role.name == "KITCHEN_STAFF" and not has_permission(current_user, "orders", "manage"):
        q = q.filter(Order.status.in_(["NEW", "ACCEPTED", "PREPARING", "READY_FOR_PICKUP"]))
    if status_filter and status_filter != "ALL":
        q = q.filter(Order.status == status_filter)
    rows = q.order_by(Order.created_at.desc()).all()
    results = [_to_order_out(o) for o in rows]
    if current_user.role.name == "KITCHEN_STAFF" and not has_permission(current_user, "customers", "view"):
        for r in results:
            r.whatsapp_number = ""
    return results


@router.get("/api/orders/stream")
async def stream_orders():
    queue = broadcaster.subscribe()

    async def event_generator():
        try:
            yield "event: connected\ndata: {\"status\": \"ok\"}\n\n"
            while True:
                msg = await queue.get()
                yield msg
        finally:
            broadcaster.unsubscribe(queue)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.patch("/api/orders/{order_id}/status", response_model=OrderOut)
async def update_order_status(
    order_id: int,
    payload: OrderStatusUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_permission(("orders", "edit"), ("kitchen", "edit"), ("orders", "approve"))),
):
    if payload.status in ("REJECTED", "CANCELLED") and not (
        has_permission(current_user, "orders", "approve")
        or has_permission(current_user, "orders", "delete")
        or has_permission(current_user, "orders", "manage")
    ):
        raise HTTPException(status_code=403, detail="Permission denied: orders:approve or orders:delete required")

    if payload.status in ("PREPARING", "READY_FOR_PICKUP") and not (
        has_permission(current_user, "kitchen", "edit") or has_permission(current_user, "orders", "edit")
    ):
        raise HTTPException(status_code=403, detail="Permission denied: kitchen:edit or orders:edit required")

    if payload.status in ("OUT_FOR_DELIVERY", "DELIVERED", "PICKED_UP") and not (
        has_permission(current_user, "orders", "edit") or has_permission(current_user, "delivery", "edit")
    ):
        raise HTTPException(status_code=403, detail="Permission denied: orders:edit or delivery:edit required")

    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    is_delivery_order = order.fulfillment_type != "PICKUP" and order.source != "DINE_IN"
    assignment = db.query(DeliveryAssignment).filter(DeliveryAssignment.order_id == order.id).first()
    if payload.status == "OUT_FOR_DELIVERY" and is_delivery_order:
        if not assignment or not assignment.delivery_staff_id:
            raise HTTPException(
                status_code=400,
                detail="Assign a delivery boy first before marking Out for Delivery",
            )
        assignment.status = "OUT_FOR_DELIVERY"
    elif payload.status == "DELIVERED" and assignment:
        assignment.status = "DELIVERED"
        assignment.delivered_at = datetime.now(timezone.utc)

    prev_status = order.status
    order.status = payload.status
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            previous_status=prev_status,
            new_status=payload.status,
            updated_by_id=current_user.id,
            notes=payload.notes,
        )
    )
    from app.api.staff import log_audit
    log_audit(
        db,
        current_user,
        action="ORDER_ACCEPTED" if payload.status in ("CONFIRMED", "ACCEPTED") else "ORDER_STATUS_UPDATED",
        module="orders",
        entity_type="order",
        entity_id=str(order.id),
        previous_value=prev_status,
        new_value=payload.status,
        details=f"Order #{order.order_number} status changed from {prev_status} to {payload.status}",
    )
    from app.services.inventory_service import process_order_inventory_on_status
    process_order_inventory_on_status(db, order, prev_status, payload.status, current_user.id)
    db.commit()

    order = (
        db.query(Order)
        .options(
            joinedload(Order.customer),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(Order.id == order.id)
        .first()
    )
    out = _to_order_out(order)
    await notify_order_status(db, order)
    await broadcaster.publish("order_updated", out.model_dump(mode="json"))
    return out
