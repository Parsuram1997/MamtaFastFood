from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import require_permission
from app.core.database import get_db
from app.models.auth import User
from app.models.orders import Order
from app.models.settings import WhatsAppIntegration, WhatsAppMessage
from app.services.aisensy import send_aisensy_template

router = APIRouter(prefix="/api/whatsapp", tags=["WhatsApp Integration"])


class IntegrationOut(BaseModel):
    provider: str
    has_api_key: bool
    has_webhook_secret: bool
    business_whatsapp_number: Optional[str] = None
    status: str
    last_checked_at: Optional[datetime] = None
    last_error: Optional[str] = None


class IntegrationUpdateIn(BaseModel):
    api_key: Optional[str] = None
    webhook_secret: Optional[str] = None
    business_whatsapp_number: Optional[str] = None


class MessageLogOut(BaseModel):
    id: int
    order_id: Optional[int] = None
    order_number: Optional[str] = None
    recipient_number: str
    template_name: str
    status: str
    error_message: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


@router.get("/integration", response_model=IntegrationOut)
def get_integration(db: Session = Depends(get_db), _: User = Depends(require_permission("whatsapp", "view"))):
    cfg = db.query(WhatsAppIntegration).first()
    if not cfg:
        cfg = WhatsAppIntegration(provider="AISENSY", status="NOT_CONNECTED")
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return IntegrationOut(
        provider=cfg.provider,
        has_api_key=bool(cfg.api_key_encrypted),
        has_webhook_secret=bool(cfg.webhook_secret_encrypted),
        business_whatsapp_number=cfg.business_whatsapp_number,
        status=cfg.status,
        last_checked_at=cfg.last_checked_at,
        last_error=cfg.last_error,
    )


@router.put("/integration", response_model=IntegrationOut)
def update_integration(
    payload: IntegrationUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("whatsapp", "manage")),
):
    cfg = db.query(WhatsAppIntegration).first()
    if not cfg:
        cfg = WhatsAppIntegration(provider="AISENSY")
        db.add(cfg)

    if payload.api_key is not None and payload.api_key.strip():
        cfg.api_key_encrypted = payload.api_key.strip()
    if payload.webhook_secret is not None and payload.webhook_secret.strip():
        cfg.webhook_secret_encrypted = payload.webhook_secret.strip()
    if payload.business_whatsapp_number is not None:
        cfg.business_whatsapp_number = payload.business_whatsapp_number.strip() or None

    cfg.status = "CONNECTED" if cfg.api_key_encrypted else "NOT_CONNECTED"
    cfg.last_checked_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cfg)
    return IntegrationOut(
        provider=cfg.provider,
        has_api_key=bool(cfg.api_key_encrypted),
        has_webhook_secret=bool(cfg.webhook_secret_encrypted),
        business_whatsapp_number=cfg.business_whatsapp_number,
        status=cfg.status,
        last_checked_at=cfg.last_checked_at,
        last_error=cfg.last_error,
    )


@router.post("/test")
async def test_integration(
    recipient_number: str = "919999999999",
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("whatsapp", "manage")),
):
    msg = await send_aisensy_template(
        db=db,
        recipient_number=recipient_number,
        template_name="order_confirmation",
        template_params=["Test Customer", "MFF-TEST-001", "NEW"],
    )
    cfg = db.query(WhatsAppIntegration).first()
    if cfg:
        cfg.last_checked_at = datetime.now(timezone.utc)
        if msg.status == "SENT":
            cfg.status = "TEST_SUCCESSFUL"
            cfg.last_error = None
        else:
            cfg.status = "ERROR"
            cfg.last_error = msg.error_message
        db.commit()
    return {"status": msg.status, "error": msg.error_message}


@router.get("/messages", response_model=List[MessageLogOut])
def list_messages(db: Session = Depends(get_db), _: User = Depends(require_permission("whatsapp", "view"))):
    rows = db.query(WhatsAppMessage).order_by(WhatsAppMessage.created_at.desc()).limit(50).all()
    order_ids = [r.order_id for r in rows if r.order_id is not None]
    order_map = (
        {o.id: o.order_number for o in db.query(Order.id, Order.order_number).filter(Order.id.in_(order_ids)).all()}
        if order_ids
        else {}
    )
    return [
        MessageLogOut(
            id=r.id,
            order_id=r.order_id,
            order_number=order_map.get(r.order_id) if r.order_id else None,
            recipient_number=r.recipient_number,
            template_name=r.template_name,
            status=r.status,
            error_message=r.error_message,
            created_at=r.created_at,
        )
        for r in rows
    ]
