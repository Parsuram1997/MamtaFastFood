import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_any_permission, require_permission
from app.core.database import get_db
from app.models.auth import User
from app.models.orders import (
    Customer,
    Order,
    Payment,
    PaymentAuditLog,
    PaymentTransaction,
    PaymentVerification,
    Refund,
)

router = APIRouter(prefix="/api/payments", tags=["Payments"])


class PaymentUpdateIn(BaseModel):
    status: str = Field(..., pattern="^(PENDING|PAID|FAILED|REFUNDED)$")
    transaction_reference: Optional[str] = None
    notes: Optional[str] = None


class CashPaidIn(BaseModel):
    received_amount_paise: Optional[int] = Field(None, ge=0)
    notes: Optional[str] = None


class UpiVerifyIn(BaseModel):
    transaction_reference: str = Field(..., min_length=3, max_length=120)
    verified: bool = True
    notes: Optional[str] = None


class RefundCreateIn(BaseModel):
    refund_amount_paise: int = Field(..., ge=1)
    reason: str = Field(..., min_length=3)
    method: str = Field("UPI", pattern="^(CASH|UPI)$")


class RefundUpdateIn(BaseModel):
    status: str = Field(..., pattern="^(REQUESTED|APPROVED|PROCESSING|REFUNDED|REJECTED)$")
    refund_reference: Optional[str] = None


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


def _serialize_payment(p: Payment) -> dict:
    o = p.order
    return {
        "id": p.id,
        "order_id": p.order_id,
        "order_number": o.order_number if o else None,
        "customer_name": o.customer.name if o and o.customer else "Customer",
        "customer_mobile": o.customer.whatsapp_number if o and o.customer else "",
        "amount_paise": p.amount_paise,
        "paid_amount_paise": p.paid_amount_paise or (p.amount_paise if p.status == "PAID" else 0),
        "method": p.method,
        "status": p.status,
        "verification_status": p.verification_status,
        "transaction_reference": p.transaction_reference,
        "notes": p.notes,
        "received_by_name": p.received_by.full_name if p.received_by else None,
        "paid_at": p.paid_at,
        "created_at": p.created_at,
    }


@router.get("/dashboard")
def get_payment_dashboard(
    range_key: str = Query("today", alias="range"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("payments", "view")),
):
    s_dt, e_dt = _parse_range(range_key, start_date, end_date)
    rows = db.query(Payment).filter(Payment.created_at >= s_dt, Payment.created_at <= e_dt).all()
    paid = [p for p in rows if p.status == "PAID"]
    cash_paise = sum(p.paid_amount_paise or p.amount_paise for p in paid if p.method == "CASH")
    upi_paise = sum(p.paid_amount_paise or p.amount_paise for p in paid if p.method == "UPI")
    pending_count = sum(1 for p in rows if p.status == "PENDING")
    failed_count = sum(1 for p in rows if p.status == "FAILED")

    refunds = (
        db.query(Refund)
        .filter(Refund.status == "REFUNDED", Refund.created_at >= s_dt, Refund.created_at <= e_dt)
        .all()
    )
    total_refunds = sum(r.refund_amount_paise for r in refunds)

    return {
        "total_collection_paise": cash_paise + upi_paise,
        "cash_collection_paise": cash_paise,
        "upi_collection_paise": upi_paise,
        "pending_payments": pending_count,
        "failed_payments": failed_count,
        "total_refunds_paise": total_refunds,
    }


@router.get("")
def list_payments(
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = Query(None),
    range_key: Optional[str] = Query(None, alias="range"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("payments", "view")),
):
    q = db.query(Payment).options(
        joinedload(Payment.order).joinedload(Order.customer),
        joinedload(Payment.received_by),
    )
    if range_key or start_date:
        s_dt, e_dt = _parse_range(range_key or "today", start_date, end_date)
        q = q.filter(Payment.created_at >= s_dt, Payment.created_at <= e_dt)
    if status_filter and status_filter != "ALL":
        q = q.filter(Payment.status == status_filter)
    if search:
        term = f"%{search.strip()}%"
        q = q.join(Order, Order.id == Payment.order_id).outerjoin(Customer, Customer.id == Order.customer_id).filter(
            or_(
                Order.order_number.ilike(term),
                Customer.name.ilike(term),
                Payment.transaction_reference.ilike(term),
            )
        )
    rows = q.order_by(Payment.created_at.desc()).all()
    return [_serialize_payment(p) for p in rows]


@router.get("/refunds/list")
def list_refunds(db: Session = Depends(get_db), _: User = Depends(require_permission("payments", "view"))):
    rows = db.query(Refund).options(joinedload(Refund.order).joinedload(Order.customer)).order_by(Refund.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "payment_id": r.payment_id,
            "order_id": r.order_id,
            "order_number": r.order.order_number if r.order else None,
            "customer_name": r.order.customer.name if r.order and r.order.customer else "Customer",
            "original_amount_paise": r.original_amount_paise,
            "refund_amount_paise": r.refund_amount_paise,
            "reason": r.reason,
            "method": r.method,
            "refund_reference": r.refund_reference,
            "status": r.status,
            "refunded_at": r.refunded_at,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/reports/summary")
def payment_reports_summary(db: Session = Depends(get_db), _: User = Depends(require_permission("payments", "view"))):
    rows = db.query(Payment).options(joinedload(Payment.received_by)).all()
    paid = [p for p in rows if p.status == "PAID"]
    staff_map: dict[str, int] = {}
    for p in paid:
        if p.method == "CASH":
            sname = p.received_by.full_name if p.received_by else "Unrecorded"
            staff_map[sname] = staff_map.get(sname, 0) + (p.paid_amount_paise or p.amount_paise)
    return {
        "cash_total_paise": sum(p.paid_amount_paise or p.amount_paise for p in paid if p.method == "CASH"),
        "upi_total_paise": sum(p.paid_amount_paise or p.amount_paise for p in paid if p.method == "UPI"),
        "pending_count": sum(1 for p in rows if p.status == "PENDING"),
        "failed_count": sum(1 for p in rows if p.status == "FAILED"),
        "staff_cash_collection": [{"staff_name": k, "amount_paise": v} for k, v in staff_map.items()],
    }


@router.get("/reports/csv")
def export_payments_csv(db: Session = Depends(get_db), _: User = Depends(require_permission("payments", "export"))):
    rows = db.query(Payment).options(joinedload(Payment.order).joinedload(Order.customer)).order_by(Payment.created_at.desc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Order ID", "Customer", "Method", "Amount (INR)", "Reference", "Status", "Paid At"])
    for p in rows:
        writer.writerow(
            [
                p.order.order_number if p.order else p.order_id,
                p.order.customer.name if p.order and p.order.customer else "",
                p.method,
                f"{p.amount_paise / 100:.2f}",
                p.transaction_reference or "",
                p.status,
                p.paid_at.isoformat() if p.paid_at else "",
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mamta_payments_report.csv"},
    )


@router.get("/reconciliation")
def payment_reconciliation(db: Session = Depends(get_db), _: User = Depends(require_permission("payments", "view"))):
    rows = db.query(Payment).options(joinedload(Payment.order)).all()
    ref_counts: dict[str, int] = {}
    for p in rows:
        if p.transaction_reference:
            ref_counts[p.transaction_reference] = ref_counts.get(p.transaction_reference, 0) + 1

    duplicates = [ref for ref, cnt in ref_counts.items() if cnt > 1]
    matched = sum(1 for p in rows if p.status == "PAID" and (p.method == "CASH" or p.verification_status == "VERIFIED"))
    pending_verification = sum(1 for p in rows if p.method == "UPI" and p.verification_status == "PENDING_VERIFICATION")
    unmatched = sum(1 for p in rows if p.status == "PAID" and p.method == "UPI" and not p.transaction_reference)

    return {
        "matched_transactions": matched,
        "pending_verification": pending_verification,
        "unmatched_transactions": unmatched,
        "duplicate_references": duplicates,
    }


@router.get("/{payment_id}")
def get_payment_details(payment_id: int, db: Session = Depends(get_db), _: User = Depends(require_permission("payments", "view"))):
    p = (
        db.query(Payment)
        .options(
            joinedload(Payment.order).joinedload(Order.customer),
            joinedload(Payment.order).joinedload(Order.items),
            joinedload(Payment.received_by),
            joinedload(Payment.verifications),
            joinedload(Payment.audit_logs),
        )
        .filter(Payment.id == payment_id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    data = _serialize_payment(p)
    data["items"] = [
        {
            "product_name": i.product_name,
            "variant_name": i.variant_name,
            "quantity": i.quantity,
            "total_price_paise": i.total_price_paise,
        }
        for i in (p.order.items if p.order else [])
    ]
    data["audit_logs"] = [
        {
            "id": l.id,
            "action": l.action,
            "previous_status": l.previous_status,
            "new_status": l.new_status,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in p.audit_logs
    ]
    return data


@router.post("/{payment_id}/mark-cash-paid")
def mark_cash_paid(
    payment_id: int,
    payload: CashPaidIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_permission(("payments", "create"), ("payments", "edit"))),
):
    p = db.query(Payment).options(joinedload(Payment.order)).filter(Payment.id == payment_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    if p.method != "CASH":
        raise HTTPException(status_code=400, detail="Only CASH payments can use this endpoint")

    prev = p.status
    amt = payload.received_amount_paise if payload.received_amount_paise is not None else p.amount_paise
    p.paid_amount_paise = amt
    p.status = "PAID"
    p.verification_status = "VERIFIED"
    p.received_by_id = current_user.id
    p.notes = payload.notes
    p.paid_at = datetime.now(timezone.utc)
    if p.order:
        p.order.payment_status = "PAID"

    db.add(PaymentTransaction(payment_id=p.id, amount_paise=amt, method="CASH", status="PAID", notes=payload.notes, created_by_id=current_user.id))
    db.add(PaymentAuditLog(payment_id=p.id, user_id=current_user.id, action="CASH_MARKED_PAID", previous_status=prev, new_status="PAID", details=payload.notes))
    db.commit()
    return {"status": "PAID", "paid_amount_paise": amt}


@router.post("/{payment_id}/verify-upi")
def verify_upi_payment(
    payment_id: int,
    payload: UpiVerifyIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_permission(("payments", "create"), ("payments", "edit"))),
):
    p = db.query(Payment).options(joinedload(Payment.order)).filter(Payment.id == payment_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")

    ref = payload.transaction_reference.strip()
    dup = db.query(Payment).filter(Payment.transaction_reference == ref, Payment.id != payment_id).first()
    if dup:
        raise HTTPException(status_code=400, detail="Duplicate UPI transaction reference")

    prev = p.status
    p.transaction_reference = ref
    p.received_by_id = current_user.id
    if payload.verified:
        p.status = "PAID"
        p.verification_status = "VERIFIED"
        p.paid_amount_paise = p.amount_paise
        p.paid_at = datetime.now(timezone.utc)
    else:
        p.status = "FAILED"
        p.verification_status = "FAILED"

    if p.order:
        p.order.payment_status = p.status

    db.add(PaymentVerification(payment_id=p.id, verified_by_id=current_user.id, transaction_reference=ref, status=p.verification_status, notes=payload.notes))
    db.add(PaymentAuditLog(payment_id=p.id, user_id=current_user.id, action="UPI_VERIFICATION", previous_status=prev, new_status=p.status, details=f"Ref: {ref}"))
    db.commit()
    return {"status": p.status, "verification_status": p.verification_status}


@router.post("/{payment_id}/refund", status_code=status.HTTP_201_CREATED)
def initiate_refund(
    payment_id: int,
    payload: RefundCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("payments", "approve")),
):
    p = db.query(Payment).filter(Payment.id == payment_id).first()
    if not p or p.status != "PAID":
        raise HTTPException(status_code=400, detail="Only PAID payments can be refunded")

    eligible = p.paid_amount_paise or p.amount_paise
    already_refunded = sum(
        r.refund_amount_paise
        for r in db.query(Refund).filter(Refund.payment_id == payment_id, Refund.status != "REJECTED").all()
    )
    if payload.refund_amount_paise + already_refunded > eligible:
        raise HTTPException(status_code=400, detail="Refund amount exceeds eligible paid amount")

    refund = Refund(
        payment_id=p.id,
        order_id=p.order_id,
        original_amount_paise=eligible,
        refund_amount_paise=payload.refund_amount_paise,
        reason=payload.reason,
        method=payload.method,
        status="REQUESTED",
        approved_by_id=current_user.id,
    )
    db.add(refund)
    db.add(PaymentAuditLog(payment_id=p.id, user_id=current_user.id, action="REFUND_REQUESTED", previous_status=p.status, new_status=p.status, details=payload.reason))
    db.commit()
    db.refresh(refund)
    return {"id": refund.id, "status": refund.status}


@router.patch("/refunds/{refund_id}")
def update_refund_status(
    refund_id: int,
    payload: RefundUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("payments", "approve")),
):
    r = db.query(Refund).filter(Refund.id == refund_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Refund not found")
    r.status = payload.status
    if payload.refund_reference:
        r.refund_reference = payload.refund_reference.strip()
    if payload.status == "REFUNDED":
        r.refunded_at = datetime.now(timezone.utc)
        p = db.query(Payment).options(joinedload(Payment.order)).filter(Payment.id == r.payment_id).first()
        if p:
            p.status = "REFUNDED"
            if p.order:
                p.order.payment_status = "REFUNDED"
    db.commit()
    return {"id": r.id, "status": r.status}


@router.patch("/{payment_id}")
def update_payment_legacy(
    payment_id: int,
    payload: PaymentUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("payments", "edit")),
):
    payment = db.query(Payment).options(joinedload(Payment.order)).filter(Payment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    if payment.method == "UPI" and payload.status == "PAID":
        ref = (payload.transaction_reference or payment.transaction_reference or "").strip()
        if not ref:
            raise HTTPException(
                status_code=400,
                detail="UPI payment cannot be marked PAID without a verified transaction reference",
            )
        payment.transaction_reference = ref
    elif payload.transaction_reference is not None:
        payment.transaction_reference = payload.transaction_reference.strip() or None

    prev = payment.status
    payment.status = payload.status
    if payload.status == "PAID":
        payment.paid_amount_paise = payment.amount_paise
        payment.verification_status = "VERIFIED"
        payment.received_by_id = current_user.id
        payment.paid_at = datetime.now(timezone.utc)

    if payment.order:
        payment.order.payment_status = payload.status

    db.add(PaymentAuditLog(payment_id=payment.id, user_id=current_user.id, action="PAYMENT_UPDATED", previous_status=prev, new_status=payload.status, details=payload.notes))
    db.commit()
    return _serialize_payment(payment)
