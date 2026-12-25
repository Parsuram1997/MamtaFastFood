import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.api.auth import _build_user_out, _issue_session_and_token
from app.api.deps import get_current_platform_admin, get_current_user, require_owner, require_super_admin
from app.core.config import settings
from app.core.database import get_db
from app.core.security import verify_password
from app.models.auth import Restaurant, Role, User
from app.models.saas import (
    OtpCode,
    PlanFeature,
    PlatformAdmin,
    PlatformAuditLog,
    SubscriptionPayment,
    SubscriptionPlan,
    Tenant,
    TenantDomain,
    TenantSetting,
    TenantSubscription,
)
from app.services.tenant_service import normalize_slug, provision_tenant, seed_default_plans, validate_subdomain

router = APIRouter(tags=["Multi-Tenant SaaS & Platform"])


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


class SelfRegisterIn(BaseModel):
    restaurant_name: str
    subdomain: str
    owner_name: str
    owner_phone: str
    owner_email: Optional[str] = None
    otp: Optional[str] = None
    plan_code: str = "TRIAL"


class AdminCreateTenantIn(BaseModel):
    restaurant_name: str
    subdomain: str
    owner_name: str
    owner_phone: str
    owner_email: Optional[str] = None
    plan_code: str = "TRIAL"


class SuspendTenantIn(BaseModel):
    reason: Optional[str] = "Suspended by platform administrator"


class ExtendTrialIn(BaseModel):
    days: int = 15


class SubscribeIn(BaseModel):
    plan_code: str
    billing_cycle: str = "MONTHLY"  # MONTHLY, YEARLY
    gateway: str = "UPI"
    payment_reference: Optional[str] = None


class PaymentWebhookIn(BaseModel):
    tenant_id: int
    status: str  # PAID, FAILED
    amount_paise: int
    gateway_order_id: Optional[str] = None
    gateway_payment_id: Optional[str] = None
    failure_reason: Optional[str] = None


class PlatformLoginIn(BaseModel):
    phone: str
    password: str


# ---------------------------------------------------------------------------
# Public / Hostname Resolution & Self-Service Onboarding
# ---------------------------------------------------------------------------


@router.get("/api/saas/resolve")
def resolve_host_tenant(
    request: Request,
    host: Optional[str] = Query(default=None),
    slug: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    raw_host = (host or request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(":")[0].strip().lower()
    base_domain = settings.PLATFORM_DOMAIN.lower()

    if slug:
        clean = normalize_slug(slug)
        tenant = db.query(Tenant).filter(Tenant.slug == clean).first()
        if not tenant:
            return {"mode": "NOT_FOUND", "platform_name": settings.PLATFORM_NAME, "tenant": None}
        return _tenant_resolve_payload(tenant, "TENANT_PUBLIC")

    if raw_host in ("", "localhost", "127.0.0.1", base_domain, f"www.{base_domain}") or raw_host.endswith(".up.railway.app"):
        return {
            "mode": "MAIN",
            "platform_name": settings.PLATFORM_NAME,
            "platform_domain": settings.PLATFORM_DOMAIN,
            "tenant": None,
        }
    if raw_host == f"admin.{base_domain}":
        return {"mode": "SUPER_ADMIN", "platform_name": settings.PLATFORM_NAME, "tenant": None}
    if raw_host == f"app.{base_domain}":
        return {"mode": "TENANT_ADMIN", "platform_name": settings.PLATFORM_NAME, "tenant": None}

    domain_row = db.query(TenantDomain).filter(TenantDomain.domain == raw_host).first()
    if domain_row:
        tenant = db.query(Tenant).filter(Tenant.id == domain_row.tenant_id).first()
        if tenant:
            return _tenant_resolve_payload(tenant, "TENANT_PUBLIC")

    if raw_host.endswith(f".{base_domain}"):
        sub = raw_host[: -(len(base_domain) + 1)]
        if sub in settings.reserved_subdomains_set:
            return {"mode": "RESERVED", "platform_name": settings.PLATFORM_NAME, "tenant": None}
        tenant = db.query(Tenant).filter(Tenant.slug == sub).first()
        if tenant:
            return _tenant_resolve_payload(tenant, "TENANT_PUBLIC")

    return {"mode": "NOT_FOUND", "platform_name": settings.PLATFORM_NAME, "tenant": None}


def _tenant_resolve_payload(tenant: Tenant, mode: str) -> dict:
    return {
        "mode": mode,
        "platform_name": settings.PLATFORM_NAME,
        "suspended": tenant.status in ("SUSPENDED", "CANCELLED"),
        "suspension_reason": tenant.suspension_reason,
        "tenant": {
            "id": tenant.id,
            "restaurant_id": tenant.restaurant_id,
            "name": tenant.name,
            "slug": tenant.slug,
            "status": tenant.status,
            "logo_url": tenant.logo_url,
            "powered_by_enabled": tenant.powered_by_enabled,
        },
    }


@router.get("/api/saas/check-subdomain")
def check_subdomain(slug: str, db: Session = Depends(get_db)):
    clean = validate_subdomain(slug)
    exists = (
        db.query(Tenant).filter(Tenant.slug == clean).first() is not None
        or db.query(Restaurant).filter(Restaurant.slug == clean).first() is not None
    )
    return {
        "slug": clean,
        "available": not exists,
        "domain": f"{clean}.{settings.PLATFORM_DOMAIN}",
    }


@router.get("/api/saas/plans")
def list_public_plans(db: Session = Depends(get_db)):
    seed_default_plans(db)
    db.commit()
    plans = (
        db.query(SubscriptionPlan)
        .options(joinedload(SubscriptionPlan.features))
        .filter(SubscriptionPlan.is_active == True)  # noqa: E712
        .order_by(SubscriptionPlan.sort_order.asc())
        .all()
    )
    return [
        {
            "id": p.id,
            "code": p.code,
            "name": p.name,
            "description": p.description,
            "monthly_price_paise": p.monthly_price_paise,
            "yearly_price_paise": p.yearly_price_paise,
            "trial_days": p.trial_days,
            "grace_days": p.grace_days,
            "features": [
                {
                    "key": f.feature_key,
                    "label": f.feature_label,
                    "enabled": f.is_enabled,
                    "limit_value": f.limit_value,
                }
                for f in p.features
            ],
        }
        for p in plans
    ]


@router.post("/api/saas/register")
def self_register_restaurant(payload: SelfRegisterIn, request: Request, db: Session = Depends(get_db)):
    clean_phone = re.sub(r"\D+", "", payload.owner_phone or "")[-10:]
    if len(clean_phone) != 10:
        raise HTTPException(status_code=400, detail="Valid 10-digit mobile number is required.")

    if payload.otp:
        now = utcnow()
        otp_row = (
            db.query(OtpCode)
            .filter(OtpCode.phone == clean_phone, OtpCode.purpose == "SIGNUP", OtpCode.consumed_at.is_(None))
            .order_by(OtpCode.id.desc())
            .first()
        )
        if not otp_row or _as_utc(otp_row.expires_at) < now or not verify_password(payload.otp.strip(), otp_row.code_hash):
            raise HTTPException(status_code=401, detail="Invalid or expired signup OTP.")
        otp_row.consumed_at = now

    tenant = provision_tenant(
        db,
        name=payload.restaurant_name,
        slug=payload.subdomain,
        owner_name=payload.owner_name,
        owner_phone=clean_phone,
        owner_email=payload.owner_email,
        plan_code=payload.plan_code or "TRIAL",
        actor_type="TENANT_OWNER",
        actor_name=payload.owner_name,
    )

    owner = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.phone == clean_phone)
        .first()
    )
    token = _issue_session_and_token(db, user=owner, tenant_id=tenant.id, request=request)
    db.commit()

    return {
        "access_token": token,
        "token_type": "bearer",
        "tenant": {
            "id": tenant.id,
            "restaurant_id": tenant.restaurant_id,
            "name": tenant.name,
            "slug": tenant.slug,
            "status": tenant.status,
            "domain": f"{tenant.slug}.{settings.PLATFORM_DOMAIN}",
            "trial_ends_at": tenant.trial_ends_at,
        },
        "user": _build_user_out(owner, db),
    }


# ---------------------------------------------------------------------------
# Tenant Subscription & Billing
# ---------------------------------------------------------------------------


@router.get("/api/saas/billing/current")
def get_current_billing(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tenant = db.query(Tenant).filter(Tenant.restaurant_id == current_user.restaurant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant profile not found.")
    sub = (
        db.query(TenantSubscription)
        .options(joinedload(TenantSubscription.plan).joinedload(SubscriptionPlan.features))
        .filter(TenantSubscription.tenant_id == tenant.id)
        .order_by(TenantSubscription.id.desc())
        .first()
    )
    payments = (
        db.query(SubscriptionPayment)
        .filter(SubscriptionPayment.tenant_id == tenant.id)
        .order_by(SubscriptionPayment.id.desc())
        .limit(20)
        .all()
    )
    now = utcnow()
    trial_end = _as_utc(tenant.trial_ends_at)
    trial_days_left = max(0, (trial_end - now).days) if trial_end else 0
    return {
        "tenant": {
            "id": tenant.id,
            "name": tenant.name,
            "slug": tenant.slug,
            "status": tenant.status,
            "trial_ends_at": tenant.trial_ends_at,
            "grace_ends_at": tenant.grace_ends_at,
            "trial_days_left": trial_days_left,
            "powered_by_enabled": tenant.powered_by_enabled,
        },
        "subscription": {
            "id": sub.id,
            "plan_code": sub.plan.code,
            "plan_name": sub.plan.name,
            "billing_cycle": sub.billing_cycle,
            "status": sub.status,
            "current_period_start": sub.current_period_start,
            "current_period_end": sub.current_period_end,
            "features": [
                {"key": f.feature_key, "label": f.feature_label, "enabled": f.is_enabled, "limit_value": f.limit_value}
                for f in (sub.plan.features if sub.plan else [])
            ],
        }
        if sub
        else None,
        "payments": [
            {
                "id": p.id,
                "amount_paise": p.amount_paise,
                "billing_cycle": p.billing_cycle,
                "gateway": p.gateway,
                "status": p.status,
                "invoice_number": p.invoice_number,
                "paid_at": p.paid_at,
                "created_at": p.created_at,
            }
            for p in payments
        ],
    }


@router.post("/api/saas/billing/subscribe")
def subscribe_or_renew(
    payload: SubscribeIn,
    current_user: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    tenant = db.query(Tenant).filter(Tenant.restaurant_id == current_user.restaurant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found.")
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == payload.plan_code.upper()).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Subscription plan not found.")

    cycle = payload.billing_cycle.upper()
    if cycle not in ("MONTHLY", "YEARLY"):
        raise HTTPException(status_code=400, detail="Billing cycle must be MONTHLY or YEARLY.")

    amount = plan.yearly_price_paise if cycle == "YEARLY" else plan.monthly_price_paise
    now = utcnow()
    period_days = 365 if cycle == "YEARLY" else 30
    period_end = now + timedelta(days=period_days)

    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant.id)
        .order_by(TenantSubscription.id.desc())
        .first()
    )
    if not sub:
        sub = TenantSubscription(tenant_id=tenant.id, plan_id=plan.id)
        db.add(sub)
        db.flush()

    sub.plan_id = plan.id
    sub.billing_cycle = cycle
    sub.status = "ACTIVE"
    sub.current_period_start = now
    sub.current_period_end = period_end
    sub.grace_ends_at = period_end + timedelta(days=plan.grace_days)

    tenant.status = "ACTIVE"
    tenant.suspended_at = None
    tenant.suspension_reason = None

    inv_no = f"SUB-{tenant.id}-{uuid.uuid4().hex[:6].upper()}"
    pay = SubscriptionPayment(
        tenant_id=tenant.id,
        subscription_id=sub.id,
        amount_paise=amount,
        billing_cycle=cycle,
        gateway=payload.gateway.upper(),
        gateway_payment_id=payload.payment_reference or f"PAY-{uuid.uuid4().hex[:8].upper()}",
        status="PAID",
        invoice_number=inv_no,
        paid_at=now,
    )
    db.add(pay)
    db.add(
        PlatformAuditLog(
            actor_type="TENANT_OWNER",
            actor_id=current_user.id,
            actor_name=current_user.full_name,
            tenant_id=tenant.id,
            action="SUBSCRIPTION_PAID",
            details=f"Activated {plan.code} ({cycle}) - Invoice {inv_no}",
        )
    )
    db.commit()
    return {"status": "ACTIVE", "plan": plan.code, "invoice_number": inv_no, "current_period_end": period_end}


@router.post("/api/saas/billing/webhook")
def subscription_payment_webhook(payload: PaymentWebhookIn, db: Session = Depends(get_db)):
    tenant = db.query(Tenant).filter(Tenant.id == payload.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found.")
    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant.id)
        .order_by(TenantSubscription.id.desc())
        .first()
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found.")

    now = utcnow()
    if payload.status.upper() == "PAID":
        sub.status = "ACTIVE"
        tenant.status = "ACTIVE"
        sub.current_period_end = now + timedelta(days=365 if sub.billing_cycle == "YEARLY" else 30)
        db.add(
            SubscriptionPayment(
                tenant_id=tenant.id,
                subscription_id=sub.id,
                amount_paise=payload.amount_paise,
                billing_cycle=sub.billing_cycle,
                gateway="RAZORPAY",
                gateway_order_id=payload.gateway_order_id,
                gateway_payment_id=payload.gateway_payment_id,
                status="PAID",
                invoice_number=f"WH-{tenant.id}-{uuid.uuid4().hex[:6].upper()}",
                paid_at=now,
            )
        )
    else:
        sub.status = "PAST_DUE"
        tenant.status = "GRACE_PERIOD"
        db.add(
            SubscriptionPayment(
                tenant_id=tenant.id,
                subscription_id=sub.id,
                amount_paise=payload.amount_paise,
                billing_cycle=sub.billing_cycle,
                gateway="RAZORPAY",
                gateway_order_id=payload.gateway_order_id,
                gateway_payment_id=payload.gateway_payment_id,
                status="FAILED",
                failure_reason=payload.failure_reason or "Payment failed",
            )
        )
    db.commit()
    return {"processed": True, "tenant_status": tenant.status}


# ---------------------------------------------------------------------------
# Super Admin & Platform Control Plane
# ---------------------------------------------------------------------------


@router.post("/api/platform/login")
def platform_admin_login(payload: PlatformLoginIn, request: Request, db: Session = Depends(get_db)):
    clean_phone = re.sub(r"\D+", "", payload.phone or "")[-10:]
    admin = (
        db.query(PlatformAdmin)
        .filter(PlatformAdmin.phone == clean_phone, PlatformAdmin.is_active == True)  # noqa: E712
        .first()
    )
    if not admin or payload.password != settings.SUPER_ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid Super Admin mobile number or password.")

    admin.last_login_at = utcnow()
    token = _issue_session_and_token(db, platform_admin=admin, request=request)
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            action="PLATFORM_ADMIN_LOGIN",
            details=f"Platform admin {admin.full_name} logged in.",
            ip_address=request.client.host if request.client else None,
        )
    )
    db.commit()
    return {
        "access_token": token,
        "token_type": "bearer",
        "is_platform_admin": True,
        "admin": {
            "id": admin.id,
            "full_name": admin.full_name,
            "phone": admin.phone,
            "email": admin.email,
            "role": admin.role,
        },
    }


@router.get("/api/platform/stats")
def platform_stats(admin: PlatformAdmin = Depends(get_current_platform_admin), db: Session = Depends(get_db)):
    tenants = db.query(Tenant).all()
    total_revenue_paise = sum(
        p.amount_paise for p in db.query(SubscriptionPayment).filter(SubscriptionPayment.status == "PAID").all()
    )
    return {
        "admin": {"full_name": admin.full_name, "role": admin.role, "phone": admin.phone},
        "total_tenants": len(tenants),
        "active_tenants": sum(1 for t in tenants if t.status == "ACTIVE"),
        "trial_tenants": sum(1 for t in tenants if t.status == "TRIAL"),
        "grace_tenants": sum(1 for t in tenants if t.status == "GRACE_PERIOD"),
        "suspended_tenants": sum(1 for t in tenants if t.status == "SUSPENDED"),
        "total_revenue_paise": total_revenue_paise,
    }


@router.get("/api/platform/tenants")
def platform_list_tenants(
    status_filter: Optional[str] = None,
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Tenant).options(joinedload(Tenant.domains)).order_by(Tenant.id.desc())
    if status_filter:
        q = q.filter(Tenant.status == status_filter.upper())
    tenants = q.all()
    result = []
    for t in tenants:
        sub = (
            db.query(TenantSubscription)
            .options(joinedload(TenantSubscription.plan))
            .filter(TenantSubscription.tenant_id == t.id)
            .order_by(TenantSubscription.id.desc())
            .first()
        )
        result.append(
            {
                "id": t.id,
                "restaurant_id": t.restaurant_id,
                "name": t.name,
                "slug": t.slug,
                "status": t.status,
                "owner_name": t.owner_name,
                "owner_phone": t.owner_phone,
                "owner_email": t.owner_email,
                "powered_by_enabled": t.powered_by_enabled,
                "domains": [d.domain for d in t.domains],
                "plan_code": sub.plan.code if sub and sub.plan else "TRIAL",
                "trial_ends_at": t.trial_ends_at,
                "grace_ends_at": t.grace_ends_at,
                "created_at": t.created_at,
            }
        )
    return result


@router.post("/api/platform/tenants")
def platform_create_tenant(
    payload: AdminCreateTenantIn,
    admin: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    tenant = provision_tenant(
        db,
        name=payload.restaurant_name,
        slug=payload.subdomain,
        owner_name=payload.owner_name,
        owner_phone=payload.owner_phone,
        owner_email=payload.owner_email,
        plan_code=payload.plan_code,
        actor_type=admin.role,
        actor_id=admin.id,
        actor_name=admin.full_name,
    )
    return {
        "id": tenant.id,
        "restaurant_id": tenant.restaurant_id,
        "name": tenant.name,
        "slug": tenant.slug,
        "status": tenant.status,
        "domain": f"{tenant.slug}.{settings.PLATFORM_DOMAIN}",
    }


@router.post("/api/platform/tenants/{tenant_id}/suspend")
def platform_suspend_tenant(
    tenant_id: int,
    payload: SuspendTenantIn,
    admin: PlatformAdmin = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found.")
    tenant.status = "SUSPENDED"
    tenant.suspended_at = utcnow()
    tenant.suspension_reason = payload.reason
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            tenant_id=tenant.id,
            action="TENANT_SUSPENDED",
            details=payload.reason,
        )
    )
    db.commit()
    return {"id": tenant.id, "status": tenant.status}


@router.post("/api/platform/tenants/{tenant_id}/activate")
def platform_activate_tenant(
    tenant_id: int,
    admin: PlatformAdmin = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found.")
    tenant.status = "ACTIVE"
    tenant.suspended_at = None
    tenant.suspension_reason = None
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            tenant_id=tenant.id,
            action="TENANT_ACTIVATED",
            details="Tenant reactivated by Super Admin.",
        )
    )
    db.commit()
    return {"id": tenant.id, "status": tenant.status}


@router.post("/api/platform/tenants/{tenant_id}/extend-trial")
def platform_extend_trial(
    tenant_id: int,
    payload: ExtendTrialIn,
    admin: PlatformAdmin = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found.")
    base = _as_utc(tenant.trial_ends_at) or utcnow()
    if base < utcnow():
        base = utcnow()
    new_end = base + timedelta(days=payload.days)
    tenant.trial_ends_at = new_end
    tenant.grace_ends_at = new_end + timedelta(days=settings.GRACE_PERIOD_DAYS)
    tenant.status = "TRIAL"
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            tenant_id=tenant.id,
            action="TRIAL_EXTENDED",
            details=f"Extended trial by {payload.days} days until {new_end.isoformat()}",
        )
    )
    db.commit()
    return {"id": tenant.id, "status": tenant.status, "trial_ends_at": tenant.trial_ends_at}


@router.post("/api/platform/jobs/run-trial-lifecycle")
def run_trial_lifecycle_job(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    """Evaluate trial expirations and grace periods without deleting any tenant data."""
    now = utcnow()
    moved_to_grace = 0
    moved_to_suspended = 0

    for tenant in db.query(Tenant).filter(Tenant.status.in_(["TRIAL", "GRACE_PERIOD"])).all():
        trial_end = _as_utc(tenant.trial_ends_at)
        grace_end = _as_utc(tenant.grace_ends_at)
        if tenant.status == "TRIAL" and trial_end and trial_end < now:
            if grace_end and grace_end > now:
                tenant.status = "GRACE_PERIOD"
                moved_to_grace += 1
            else:
                tenant.status = "SUSPENDED"
                tenant.suspended_at = now
                tenant.suspension_reason = "Trial expired"
                moved_to_suspended += 1
        elif tenant.status == "GRACE_PERIOD" and grace_end and grace_end < now:
            tenant.status = "SUSPENDED"
            tenant.suspended_at = now
            tenant.suspension_reason = "Grace period expired"
            moved_to_suspended += 1

    db.commit()
    return {"moved_to_grace": moved_to_grace, "moved_to_suspended": moved_to_suspended}


@router.get("/api/platform/audit-logs")
def platform_audit_logs(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    logs = db.query(PlatformAuditLog).order_by(PlatformAuditLog.id.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "actor_type": l.actor_type,
            "actor_name": l.actor_name,
            "tenant_id": l.tenant_id,
            "action": l.action,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in logs
    ]


class PlanCreateIn(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    monthly_price_paise: int = 99900
    yearly_price_paise: int = 999900
    trial_days: int = 15
    grace_days: int = 5


class DomainCreateIn(BaseModel):
    tenant_id: int
    domain: str


class PlatformUserCreateIn(BaseModel):
    full_name: str
    phone: str
    email: Optional[str] = None
    role: str = "PLATFORM_STAFF"


@router.get("/api/platform/overview")
def platform_overview(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    now = utcnow()
    tenants = db.query(Tenant).all()
    subs = db.query(TenantSubscription).options(joinedload(TenantSubscription.plan)).all()
    payments = db.query(SubscriptionPayment).all()

    plan_counts: dict[str, int] = {}
    for t in tenants:
        latest_sub = next((s for s in reversed(subs) if s.tenant_id == t.id), None)
        pcode = latest_sub.plan.name if latest_sub and latest_sub.plan else "Trial"
        plan_counts[pcode] = plan_counts.get(pcode, 0) + 1

    trials_ending_soon = sum(
        1
        for t in tenants
        if t.status == "TRIAL"
        and t.trial_ends_at
        and 0 <= (_as_utc(t.trial_ends_at) - now).days <= 3
    )
    expired_subs = sum(1 for t in tenants if t.status in ("GRACE_PERIOD", "SUSPENDED"))
    pending_payments = sum(1 for p in payments if p.status == "PENDING")

    return {
        "plan_distribution": [{"name": k, "count": v} for k, v in plan_counts.items()],
        "alerts": {
            "trials_ending_soon": trials_ending_soon,
            "expired_subscriptions": expired_subs,
            "pending_payments": pending_payments,
        },
    }


@router.get("/api/platform/subscriptions")
def platform_list_subscriptions(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    subs = (
        db.query(TenantSubscription)
        .options(joinedload(TenantSubscription.tenant), joinedload(TenantSubscription.plan))
        .order_by(TenantSubscription.id.desc())
        .all()
    )
    return [
        {
            "id": s.id,
            "tenant_id": s.tenant_id,
            "tenant_name": s.tenant.name if s.tenant else "-",
            "tenant_slug": s.tenant.slug if s.tenant else "-",
            "plan_code": s.plan.code if s.plan else "-",
            "plan_name": s.plan.name if s.plan else "-",
            "billing_cycle": s.billing_cycle,
            "status": s.status,
            "current_period_start": s.current_period_start,
            "current_period_end": s.current_period_end,
            "trial_ends_at": s.trial_ends_at,
            "auto_renew": s.auto_renew,
        }
        for s in subs
    ]


@router.get("/api/platform/payments")
def platform_list_payments(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(SubscriptionPayment).order_by(SubscriptionPayment.id.desc()).all()
    tenants_map = {t.id: t.name for t in db.query(Tenant).all()}
    return [
        {
            "id": p.id,
            "tenant_id": p.tenant_id,
            "tenant_name": tenants_map.get(p.tenant_id, f"Tenant #{p.tenant_id}"),
            "amount_paise": p.amount_paise,
            "billing_cycle": p.billing_cycle,
            "gateway": p.gateway,
            "status": p.status,
            "invoice_number": p.invoice_number,
            "paid_at": p.paid_at,
            "created_at": p.created_at,
        }
        for p in rows
    ]


@router.get("/api/platform/plans")
def platform_list_plans(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    seed_default_plans(db)
    db.commit()
    plans = db.query(SubscriptionPlan).options(joinedload(SubscriptionPlan.features)).order_by(SubscriptionPlan.sort_order).all()
    return [
        {
            "id": p.id,
            "code": p.code,
            "name": p.name,
            "description": p.description,
            "monthly_price_paise": p.monthly_price_paise,
            "yearly_price_paise": p.yearly_price_paise,
            "trial_days": p.trial_days,
            "grace_days": p.grace_days,
            "is_active": p.is_active,
            "features": [{"key": f.feature_key, "label": f.feature_label, "enabled": f.is_enabled} for f in p.features],
        }
        for p in plans
    ]


@router.post("/api/platform/plans")
def platform_create_plan(
    payload: PlanCreateIn,
    admin: PlatformAdmin = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    if db.query(SubscriptionPlan).filter(SubscriptionPlan.code == code).first():
        raise HTTPException(status_code=400, detail="Plan code already exists.")
    plan = SubscriptionPlan(
        code=code,
        name=payload.name.strip(),
        description=payload.description,
        monthly_price_paise=payload.monthly_price_paise,
        yearly_price_paise=payload.yearly_price_paise,
        trial_days=payload.trial_days,
        grace_days=payload.grace_days,
        is_active=True,
    )
    db.add(plan)
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            action="PLAN_CREATED",
            details=f"Created plan {plan.name} ({code})",
        )
    )
    db.commit()
    return {"id": plan.id, "code": plan.code, "name": plan.name}


@router.get("/api/platform/domains")
def platform_list_domains(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(TenantDomain).options(joinedload(TenantDomain.tenant)).order_by(TenantDomain.id.desc()).all()
    return [
        {
            "id": d.id,
            "tenant_id": d.tenant_id,
            "tenant_name": d.tenant.name if d.tenant else "-",
            "domain": d.domain,
            "subdomain": d.subdomain,
            "is_primary": d.is_primary,
            "is_verified": d.is_verified,
            "ssl_status": d.ssl_status,
            "created_at": d.created_at,
        }
        for d in rows
    ]


@router.post("/api/platform/domains")
def platform_add_domain(
    payload: DomainCreateIn,
    admin: PlatformAdmin = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    tenant = db.query(Tenant).filter(Tenant.id == payload.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found.")
    dom = payload.domain.strip().lower()
    if db.query(TenantDomain).filter(TenantDomain.domain == dom).first():
        raise HTTPException(status_code=400, detail="Domain already registered.")
    row = TenantDomain(
        tenant_id=tenant.id,
        restaurant_id=tenant.restaurant_id,
        domain=dom,
        is_primary=False,
        is_verified=True,
        ssl_status="ACTIVE",
    )
    db.add(row)
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            tenant_id=tenant.id,
            action="DOMAIN_ADDED",
            details=f"Added custom domain {dom} for {tenant.name}",
        )
    )
    db.commit()
    return {"id": row.id, "domain": row.domain}


@router.get("/api/platform/users")
def platform_list_users(
    _: PlatformAdmin = Depends(get_current_platform_admin),
    db: Session = Depends(get_db),
):
    admins = db.query(PlatformAdmin).order_by(PlatformAdmin.id.asc()).all()
    return [
        {
            "id": a.id,
            "full_name": a.full_name,
            "phone": a.phone,
            "email": a.email,
            "role": a.role,
            "is_active": a.is_active,
            "last_login_at": a.last_login_at,
            "created_at": a.created_at,
        }
        for a in admins
    ]


@router.post("/api/platform/users")
def platform_create_user(
    payload: PlatformUserCreateIn,
    admin: PlatformAdmin = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    clean_phone = re.sub(r"\D+", "", payload.phone or "")[-10:]
    if len(clean_phone) != 10:
        raise HTTPException(status_code=400, detail="Valid 10-digit phone required.")
    if db.query(PlatformAdmin).filter(PlatformAdmin.phone == clean_phone).first():
        raise HTTPException(status_code=400, detail="Platform user with this phone already exists.")
    row = PlatformAdmin(
        full_name=payload.full_name.strip(),
        phone=clean_phone,
        email=payload.email,
        role=payload.role.upper(),
        is_active=True,
    )
    db.add(row)
    db.add(
        PlatformAuditLog(
            actor_type=admin.role,
            actor_id=admin.id,
            actor_name=admin.full_name,
            action="PLATFORM_USER_CREATED",
            details=f"Added {row.role} {row.full_name} ({clean_phone})",
        )
    )
    db.commit()
    return {"id": row.id, "full_name": row.full_name, "role": row.role}
