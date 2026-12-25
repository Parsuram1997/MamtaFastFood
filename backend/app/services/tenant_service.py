import json
import re
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.models.auth import Restaurant, Role, User
from app.models.finance import FinanceSettings, FinancialAccount
from app.models.inventory import InventorySettings
from app.models.saas import (
    PlanFeature,
    PlatformAuditLog,
    SubscriptionPlan,
    Tenant,
    TenantDomain,
    TenantSetting,
    TenantSubscription,
    TenantUser,
)
from app.models.settings import BusinessHour, RestaurantSettings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def normalize_slug(raw: str) -> str:
    slug = re.sub(r"[^a-z0-9-]+", "-", (raw or "").strip().lower()).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)
    return slug


def validate_subdomain(slug: str) -> str:
    clean = normalize_slug(slug)
    if len(clean) < 3 or len(clean) > 63:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subdomain must be between 3 and 63 characters.",
        )
    if clean in settings.reserved_subdomains_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Subdomain '{clean}' is reserved.",
        )
    return clean


def apply_rls_context(db: Session, tenant_id: int | None) -> None:
    """Set transaction-local PostgreSQL tenant context for Row-Level Security."""
    bind = db.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return
    if tenant_id is None:
        db.execute(text("SELECT set_config('app.current_tenant_id', '', true)"))
    else:
        db.execute(text("SELECT set_config('app.current_tenant_id', :tid, true)"), {"tid": str(int(tenant_id))})


def seed_default_plans(db: Session) -> None:
    plans_spec = [
        {
            "code": "TRIAL",
            "name": "15-Day Free Trial",
            "description": "Full access to POS, Kitchen, Inventory, Finance & Online Ordering for 15 days.",
            "monthly_price_paise": 0,
            "yearly_price_paise": 0,
            "trial_days": settings.TRIAL_DAYS,
            "grace_days": settings.GRACE_PERIOD_DAYS,
            "sort_order": 1,
            "features": [
                ("pos_orders", "POS & Live Orders", True, None),
                ("kitchen", "Kitchen Display System", True, None),
                ("tables", "Table Management", True, 25),
                ("inventory", "Inventory & Recipes", True, None),
                ("finance", "Finance & P&L", True, None),
                ("online_storefront", "Public Ordering Website", True, None),
                ("whatsapp", "WhatsApp Notifications", True, None),
            ],
        },
        {
            "code": "STARTER",
            "name": "Starter Plan",
            "description": "Essential POS, Live Orders, Menu & Public Ordering Storefront.",
            "monthly_price_paise": 99900,
            "yearly_price_paise": 999900,
            "trial_days": settings.TRIAL_DAYS,
            "grace_days": settings.GRACE_PERIOD_DAYS,
            "sort_order": 2,
            "features": [
                ("pos_orders", "POS & Live Orders", True, None),
                ("kitchen", "Kitchen Display System", True, None),
                ("tables", "Table Management", True, 15),
                ("inventory", "Inventory & Recipes", False, None),
                ("finance", "Finance & P&L", False, None),
                ("online_storefront", "Public Ordering Website", True, None),
                ("whatsapp", "WhatsApp Notifications", False, None),
            ],
        },
        {
            "code": "GROWTH",
            "name": "Growth Plan",
            "description": "Complete Restaurant OS with Inventory, Delivery, Finance & WhatsApp.",
            "monthly_price_paise": 199900,
            "yearly_price_paise": 1999900,
            "trial_days": settings.TRIAL_DAYS,
            "grace_days": settings.GRACE_PERIOD_DAYS,
            "sort_order": 3,
            "features": [
                ("pos_orders", "POS & Live Orders", True, None),
                ("kitchen", "Kitchen Display System", True, None),
                ("tables", "Table Management", True, 50),
                ("inventory", "Inventory & Recipes", True, None),
                ("finance", "Finance & P&L", True, None),
                ("online_storefront", "Public Ordering Website", True, None),
                ("whatsapp", "WhatsApp Notifications", True, None),
            ],
        },
        {
            "code": "ENTERPRISE",
            "name": "Enterprise Plan",
            "description": "Unlimited tables, custom domain support & priority onboarding.",
            "monthly_price_paise": 399900,
            "yearly_price_paise": 3999900,
            "trial_days": settings.TRIAL_DAYS,
            "grace_days": settings.GRACE_PERIOD_DAYS,
            "sort_order": 4,
            "features": [
                ("pos_orders", "POS & Live Orders", True, None),
                ("kitchen", "Kitchen Display System", True, None),
                ("tables", "Table Management", True, None),
                ("inventory", "Inventory & Recipes", True, None),
                ("finance", "Finance & P&L", True, None),
                ("online_storefront", "Public Ordering Website", True, None),
                ("whatsapp", "WhatsApp Notifications", True, None),
                ("custom_domain", "Custom Domain SSL", True, None),
            ],
        },
    ]

    for spec in plans_spec:
        plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == spec["code"]).first()
        if not plan:
            plan = SubscriptionPlan(
                code=spec["code"],
                name=spec["name"],
                description=spec["description"],
                monthly_price_paise=spec["monthly_price_paise"],
                yearly_price_paise=spec["yearly_price_paise"],
                trial_days=spec["trial_days"],
                grace_days=spec["grace_days"],
                sort_order=spec["sort_order"],
                is_active=True,
            )
            db.add(plan)
            db.flush()

        existing_keys = {f.feature_key for f in db.query(PlanFeature).filter(PlanFeature.plan_id == plan.id).all()}
        for f_key, f_label, f_enabled, f_limit in spec["features"]:
            if f_key not in existing_keys:
                db.add(
                    PlanFeature(
                        plan_id=plan.id,
                        feature_key=f_key,
                        feature_label=f_label,
                        is_enabled=f_enabled,
                        limit_value=f_limit,
                    )
                )


def _create_tenant_default_roles(db: Session, restaurant_id: int) -> dict[str, Role]:
    from app.api.deps import DEFAULT_ROLE_PERMISSIONS

    role_defs = [
        ("OWNER", "Full access to all restaurant modules and settings", True),
        ("STAFF", "Front desk & general operational staff", True),
        ("ORDER_MANAGER", "Manages orders, customers, delivery and payments", True),
        ("KITCHEN_STAFF", "Manages kitchen preparation workflow", True),
        ("DELIVERY_BOY", "Manages assigned deliveries", True),
    ]
    created: dict[str, Role] = {}
    for rname, rdesc, is_sys in role_defs:
        existing = (
            db.query(Role)
            .filter(Role.restaurant_id == restaurant_id, Role.name == rname)
            .first()
        )
        if not existing:
            existing = Role(
                restaurant_id=restaurant_id,
                name=rname,
                description=rdesc,
                permissions_json=json.dumps(DEFAULT_ROLE_PERMISSIONS.get(rname, {})),
                is_system=is_sys,
            )
            db.add(existing)
            db.flush()
        created[rname] = existing
    return created


def provision_tenant(
    db: Session,
    *,
    name: str,
    slug: str,
    owner_name: str,
    owner_phone: str,
    owner_email: str | None = None,
    plan_code: str = "TRIAL",
    actor_type: str = "TENANT_OWNER",
    actor_id: int | None = None,
    actor_name: str | None = None,
) -> Tenant:
    clean_slug = validate_subdomain(slug)
    clean_phone = re.sub(r"\D+", "", owner_phone or "")[-10:]
    if len(clean_phone) != 10:
        raise HTTPException(status_code=400, detail="Valid 10-digit owner mobile number is required.")

    if db.query(Tenant).filter(Tenant.slug == clean_slug).first() or db.query(Restaurant).filter(Restaurant.slug == clean_slug).first():
        raise HTTPException(status_code=400, detail=f"Subdomain '{clean_slug}' is already taken.")

    seed_default_plans(db)
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == plan_code).first()
    if not plan:
        plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == "TRIAL").first()

    restaurant = Restaurant(name=name.strip(), slug=clean_slug, is_active=True)
    db.add(restaurant)
    db.flush()

    now = utcnow()
    trial_ends = now + timedelta(days=plan.trial_days if plan else settings.TRIAL_DAYS)
    grace_ends = trial_ends + timedelta(days=plan.grace_days if plan else settings.GRACE_PERIOD_DAYS)

    tenant = Tenant(
        restaurant_id=restaurant.id,
        name=name.strip(),
        slug=clean_slug,
        status="TRIAL",
        owner_name=owner_name.strip(),
        owner_phone=clean_phone,
        owner_email=owner_email.strip() if owner_email else None,
        powered_by_enabled=True,
        trial_starts_at=now,
        trial_ends_at=trial_ends,
        grace_ends_at=grace_ends,
    )
    db.add(tenant)
    db.flush()

    domain_host = f"{clean_slug}.{settings.PLATFORM_DOMAIN}"
    db.add(
        TenantDomain(
            tenant_id=tenant.id,
            restaurant_id=restaurant.id,
            domain=domain_host,
            subdomain=clean_slug,
            is_primary=True,
            is_verified=True,
            ssl_status="ACTIVE",
        )
    )
    db.add(
        TenantSetting(
            tenant_id=tenant.id,
            platform_branding_visible=True,
            support_whatsapp=clean_phone,
        )
    )
    db.add(
        TenantSubscription(
            tenant_id=tenant.id,
            plan_id=plan.id,
            billing_cycle="TRIAL",
            status="TRIAL",
            current_period_start=now,
            current_period_end=trial_ends,
            trial_ends_at=trial_ends,
            grace_ends_at=grace_ends,
            auto_renew=True,
        )
    )

    roles = _create_tenant_default_roles(db, restaurant.id)
    owner_role = roles["OWNER"]

    # Reuse existing User if phone already registered on platform, else create new User
    user = db.query(User).filter(User.phone == clean_phone).first()
    if not user:
        username_candidate = f"owner_{clean_slug}"[:75]
        if db.query(User).filter(User.username == username_candidate).first():
            username_candidate = f"owner_{clean_slug}_{restaurant.id}"[:75]
        user = User(
            username=username_candidate,
            email=owner_email.strip() if owner_email else None,
            full_name=owner_name.strip(),
            phone=clean_phone,
            hashed_password=get_password_hash(f"otp-only-{clean_phone}-{now.timestamp()}"),
            role_id=owner_role.id,
            restaurant_id=restaurant.id,
            is_active=True,
        )
        db.add(user)
        db.flush()

    db.add(
        TenantUser(
            tenant_id=tenant.id,
            restaurant_id=restaurant.id,
            user_id=user.id,
            role_id=owner_role.id,
            is_active=True,
            is_default=True,
        )
    )

    db.add(
        RestaurantSettings(
            restaurant_id=restaurant.id,
            restaurant_name=name.strip(),
            owner_name=owner_name.strip(),
            phone_number=clean_phone,
            whatsapp_number=clean_phone,
            business_email=owner_email.strip() if owner_email else None,
        )
    )

    for day in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]:
        db.add(BusinessHour(restaurant_id=restaurant.id, day_of_week=day, open_time="10:00", close_time="22:30", is_closed=False))

    db.add(InventorySettings(restaurant_id=restaurant.id))
    cash_acc = FinancialAccount(restaurant_id=restaurant.id, name="Cash in Hand", account_type="CASH", is_default=True)
    db.add(cash_acc)
    db.flush()
    db.add(FinanceSettings(restaurant_id=restaurant.id, default_cash_account_id=cash_acc.id))

    db.add(
        PlatformAuditLog(
            actor_type=actor_type,
            actor_id=actor_id,
            actor_name=actor_name or owner_name,
            tenant_id=tenant.id,
            action="TENANT_CREATED",
            details=f"Provisioned tenant '{name.strip()}' ({domain_host}) with {settings.TRIAL_DAYS}-day trial.",
        )
    )

    db.commit()
    db.refresh(tenant)
    return tenant
