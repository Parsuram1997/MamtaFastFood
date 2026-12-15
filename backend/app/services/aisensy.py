import json
from typing import List, Optional
import httpx
from sqlalchemy.orm import Session

from app.models.orders import Order
from app.models.settings import WhatsAppIntegration, WhatsAppMessage

AISENSY_CAMPAIGN_URL = "https://backend.aisensy.com/campaign/t1/api/v2"

STATUS_TEMPLATES = {
    "NEW": "order_confirmation",
    "ACCEPTED": "order_accepted",
    "PREPARING": "order_preparing",
    "READY_FOR_PICKUP": "order_ready_pickup",
    "PICKED_UP": "order_picked_up",
    "OUT_FOR_DELIVERY": "order_out_for_delivery",
    "DELIVERED": "order_delivered",
    "CANCELLED": "order_cancelled",
    "REJECTED": "order_cancelled",
}


async def send_aisensy_template(
    db: Session,
    recipient_number: str,
    template_name: str,
    template_params: List[str],
    order_id: Optional[int] = None,
) -> WhatsAppMessage:
    """Send a template message via AiSensy Campaign API v2 and record the exact result."""
    cfg = db.query(WhatsAppIntegration).first()
    msg = WhatsAppMessage(
        order_id=order_id,
        recipient_number=recipient_number,
        template_name=template_name,
        payload_json=json.dumps({"templateParams": template_params}),
        status="PENDING",
    )
    db.add(msg)

    if not cfg or not cfg.api_key_encrypted:
        msg.status = "FAILED"
        msg.error_message = "AiSensy API key is not configured"
        db.commit()
        db.refresh(msg)
        return msg

    payload = {
        "apiKey": cfg.api_key_encrypted,
        "campaignName": template_name,
        "destination": recipient_number,
        "userName": "Mamta Fast Food Center",
        "templateParams": template_params,
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(AISENSY_CAMPAIGN_URL, json=payload)
        if 200 <= resp.status_code < 300:
            msg.status = "SENT"
            data = resp.json() if resp.content else {}
            msg.provider_message_id = str(data.get("messageId") or data.get("id") or "")
        else:
            msg.status = "FAILED"
            msg.error_message = f"HTTP {resp.status_code}: {resp.text[:250]}"
    except Exception as exc:
        msg.status = "FAILED"
        msg.error_message = str(exc)[:250]

    db.commit()
    db.refresh(msg)
    return msg


async def notify_order_status(db: Session, order: Order) -> Optional[WhatsAppMessage]:
    template = STATUS_TEMPLATES.get(order.status)
    if not template or not order.customer:
        return None
    return await send_aisensy_template(
        db=db,
        recipient_number=order.customer.whatsapp_number,
        template_name=template,
        template_params=[order.customer.name, order.order_number, order.status],
        order_id=order.id,
    )
