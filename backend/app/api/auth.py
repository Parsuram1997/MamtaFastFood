import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_role_permissions, oauth2_scheme, require_owner
from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, decode_access_token, get_password_hash, verify_password
from app.models.auth import AuditLog, Role, User
from app.models.saas import OtpCode, PlatformAdmin, PlatformAuditLog, Tenant, TenantUser, UserSession
from app.schemas.auth import (
    LoginRequest,
    OtpRequestIn,
    OtpVerifyIn,
    SwitchTenantIn,
    TenantMembershipOut,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw or "")
    if len(digits) >= 10:
        return digits[-10:]
    raise HTTPException(status_code=400, detail="Valid 10-digit mobile number is required.")


def _get_user_tenants(db: Session, user: User) -> list[TenantMembershipOut]:
    rows = (
        db.query(TenantUser, Tenant, Role)
        .join(Tenant, TenantUser.tenant_id == Tenant.id)
        .join(Role, TenantUser.role_id == Role.id)
        .filter(TenantUser.user_id == user.id, TenantUser.is_active == True)  # noqa: E712
        .all()
    )
    out = [
        TenantMembershipOut(
            tenant_id=t.id,
            restaurant_id=t.restaurant_id,
            name=t.name,
            slug=t.slug,
            status=t.status,
            role_name=r.name,
            is_default=tu.is_default,
        )
        for tu, t, r in rows
    ]
    if not out and user.restaurant_id:
        t = db.query(Tenant).filter(Tenant.restaurant_id == user.restaurant_id).first()
        if t:
            out.append(
                TenantMembershipOut(
                    tenant_id=t.id,
                    restaurant_id=t.restaurant_id,
                    name=t.name,
                    slug=t.slug,
                    status=t.status,
                    role_name=user.role.name if user.role else "STAFF",
                    is_default=True,
                )
            )
    return out


def _build_user_out(user: User, db: Session | None = None) -> UserOut:
    out = UserOut.model_validate(user)
    out.permissions = get_role_permissions(user.role)
    if db is not None:
        out.tenants = _get_user_tenants(db, user)
    return out


def _issue_session_and_token(
    db: Session,
    *,
    user: User | None = None,
    platform_admin: PlatformAdmin | None = None,
    tenant_id: int | None = None,
    request: Request | None = None,
) -> str:
    sid = uuid.uuid4().hex
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    sess = UserSession(
        session_id=sid,
        user_id=user.id if user else None,
        platform_admin_id=platform_admin.id if platform_admin else None,
        active_tenant_id=tenant_id,
        phone=user.phone if user else (platform_admin.phone if platform_admin else None),
        ip_address=request.client.host if request and request.client else None,
        user_agent=(request.headers.get("user-agent") or "")[:250] if request else None,
        expires_at=expires,
    )
    db.add(sess)
    db.flush()

    if platform_admin:
        return create_access_token(
            data={
                "sub": f"platform:{platform_admin.phone}",
                "is_platform_admin": True,
                "platform_admin_id": platform_admin.id,
                "platform_role": platform_admin.role,
                "sid": sid,
            }
        )

    assert user is not None
    return create_access_token(
        data={
            "sub": user.username,
            "uid": user.id,
            "role": user.role.name if user.role else "STAFF",
            "tenant_id": tenant_id,
            "sid": sid,
        }
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.username == payload.username.strip())
        .first()
    )
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact the owner.",
        )

    tenant = db.query(Tenant).filter(Tenant.restaurant_id == user.restaurant_id).first()
    if tenant and tenant.status in ("SUSPENDED", "CANCELLED"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Restaurant account is suspended. Please renew your subscription.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            restaurant_id=user.restaurant_id,
            user_id=user.id,
            staff_name=user.full_name,
            action="USER_LOGIN",
            module="auth",
            entity_type="User",
            entity_id=str(user.id),
            details=f"Logged in as {user.role.name}",
            ip_address=request.client.host if request.client else None,
        )
    )
    token = _issue_session_and_token(
        db,
        user=user,
        tenant_id=tenant.id if tenant else None,
        request=request,
    )
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=token, user=_build_user_out(user, db))


@router.post("/otp/request")
def request_otp(payload: OtpRequestIn, request: Request, db: Session = Depends(get_db)):
    phone = _normalize_phone(payload.phone)
    purpose = (payload.purpose or "LOGIN").upper()
    now = datetime.now(timezone.utc)
    one_hour_ago = now - timedelta(hours=1)

    recent_count = (
        db.query(OtpCode)
        .filter(OtpCode.phone == phone, OtpCode.created_at >= one_hour_ago)
        .count()
    )
    if recent_count >= settings.OTP_RATE_LIMIT_PER_HOUR:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many OTP requests. Please wait before trying again.",
        )

    if purpose == "PLATFORM_LOGIN":
        admin = db.query(PlatformAdmin).filter(PlatformAdmin.phone == phone, PlatformAdmin.is_active == True).first()  # noqa: E712
        if not admin:
            raise HTTPException(status_code=404, detail="No active platform admin account found for this mobile number.")
    elif purpose == "LOGIN":
        user = db.query(User).filter(User.phone == phone, User.is_active == True).first()  # noqa: E712
        if not user:
            raise HTTPException(status_code=404, detail="No active restaurant account found for this mobile number.")

    code = f"{secrets.randbelow(900000) + 100000}"
    otp_row = OtpCode(
        phone=phone,
        purpose=purpose,
        code_hash=get_password_hash(code),
        expires_at=now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES),
        ip_address=request.client.host if request.client else None,
    )
    db.add(otp_row)
    db.commit()

    resp = {
        "status": "sent",
        "phone": phone,
        "expires_in_seconds": settings.OTP_EXPIRE_MINUTES * 60,
        "message": f"OTP sent to +91-{phone}",
    }
    if settings.OTP_DEV_ECHO or settings.APP_ENV != "production":
        resp["dev_otp"] = code
    return resp


@router.post("/otp/verify")
def verify_otp(payload: OtpVerifyIn, request: Request, db: Session = Depends(get_db)):
    phone = _normalize_phone(payload.phone)
    purpose = (payload.purpose or "LOGIN").upper()
    now = datetime.now(timezone.utc)

    otp_row = (
        db.query(OtpCode)
        .filter(
            OtpCode.phone == phone,
            OtpCode.purpose == purpose,
            OtpCode.consumed_at.is_(None),
        )
        .order_by(OtpCode.id.desc())
        .first()
    )
    if not otp_row:
        raise HTTPException(status_code=400, detail="No active OTP found. Please request a new OTP.")

    exp = otp_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new OTP.")

    if otp_row.attempts >= otp_row.max_attempts:
        raise HTTPException(status_code=429, detail="Maximum OTP verification attempts exceeded.")

    if not verify_password(payload.otp.strip(), otp_row.code_hash):
        otp_row.attempts += 1
        db.commit()
        raise HTTPException(status_code=401, detail="Invalid OTP code.")

    otp_row.consumed_at = now

    if purpose == "PLATFORM_LOGIN":
        admin = db.query(PlatformAdmin).filter(PlatformAdmin.phone == phone, PlatformAdmin.is_active == True).first()  # noqa: E712
        if not admin:
            raise HTTPException(status_code=403, detail="Platform admin account not found or inactive.")
        admin.last_login_at = now
        token = _issue_session_and_token(db, platform_admin=admin, request=request)
        db.add(
            PlatformAuditLog(
                actor_type=admin.role,
                actor_id=admin.id,
                actor_name=admin.full_name,
                action="PLATFORM_ADMIN_OTP_LOGIN",
                details=f"Platform admin {admin.full_name} logged in via OTP.",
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

    if purpose in ("SIGNUP", "CUSTOMER_LOGIN"):
        db.commit()
        return {"verified": True, "phone": phone, "purpose": purpose}

    user = db.query(User).options(joinedload(User.role)).filter(User.phone == phone, User.is_active == True).first()  # noqa: E712
    if not user:
        raise HTTPException(status_code=404, detail="User account not found.")

    memberships = _get_user_tenants(db, user)
    selected_tenant = None
    if payload.tenant_id:
        selected_tenant = next((m for m in memberships if m.tenant_id == payload.tenant_id), None)
        if not selected_tenant:
            raise HTTPException(status_code=403, detail="Not a member of the requested restaurant.")
    elif memberships:
        selected_tenant = next((m for m in memberships if m.is_default), memberships[0])

    if selected_tenant and selected_tenant.status in ("SUSPENDED", "CANCELLED"):
        raise HTTPException(status_code=403, detail="Restaurant account is suspended.")

    if selected_tenant and user.restaurant_id != selected_tenant.restaurant_id:
        tu = (
            db.query(TenantUser)
            .filter(TenantUser.user_id == user.id, TenantUser.tenant_id == selected_tenant.tenant_id)
            .first()
        )
        if tu:
            user.restaurant_id = tu.restaurant_id
            user.role_id = tu.role_id
            user.role = db.query(Role).filter(Role.id == tu.role_id).first()

    user.last_login_at = now
    db.add(
        AuditLog(
            restaurant_id=user.restaurant_id,
            user_id=user.id,
            staff_name=user.full_name,
            action="USER_OTP_LOGIN",
            module="auth",
            entity_type="User",
            entity_id=str(user.id),
            details=f"Logged in via Mobile OTP ({phone})",
            ip_address=request.client.host if request.client else None,
        )
    )
    token = _issue_session_and_token(
        db,
        user=user,
        tenant_id=selected_tenant.tenant_id if selected_tenant else None,
        request=request,
    )
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=token, user=_build_user_out(user, db))


@router.post("/switch-tenant", response_model=TokenResponse)
def switch_tenant(
    payload: SwitchTenantIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tu = (
        db.query(TenantUser)
        .filter(
            TenantUser.user_id == current_user.id,
            TenantUser.tenant_id == payload.tenant_id,
            TenantUser.is_active == True,  # noqa: E712
        )
        .first()
    )
    if not tu:
        raise HTTPException(status_code=403, detail="You do not have access to this restaurant.")

    tenant = db.query(Tenant).filter(Tenant.id == tu.tenant_id).first()
    if not tenant or tenant.status in ("SUSPENDED", "CANCELLED"):
        raise HTTPException(status_code=403, detail="Target restaurant is suspended or inactive.")

    current_user.restaurant_id = tu.restaurant_id
    current_user.role_id = tu.role_id
    current_user.role = db.query(Role).filter(Role.id == tu.role_id).first()
    token = _issue_session_and_token(db, user=current_user, tenant_id=tenant.id, request=request)
    db.commit()
    db.refresh(current_user)
    return TokenResponse(access_token=token, user=_build_user_out(current_user, db))


@router.post("/logout")
def logout(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    payload = decode_access_token(token)
    if payload and payload.get("sid"):
        sess = db.query(UserSession).filter(UserSession.session_id == payload["sid"]).first()
        if sess:
            sess.is_revoked = True
            db.commit()
    return {"status": "logged_out"}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _build_user_out(current_user, db)


@router.get("/owner-check")
def owner_only_check(current_user: User = Depends(require_owner)):
    return {"status": "ok", "role": current_user.role.name}
