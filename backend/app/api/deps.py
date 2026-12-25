import json
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.auth import Role, User
from app.models.saas import PlatformAdmin, Tenant, TenantUser, UserSession
from app.services.tenant_service import apply_rls_context

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

MODULES = [
    "dashboard",
    "orders",
    "kitchen",
    "delivery",
    "customers",
    "menu",
    "inventory",
    "finance",
    "payments",
    "staff",
    "reports",
    "whatsapp",
    "settings",
]

PERMISSION_ACTIONS = ["view", "create", "edit", "delete", "approve", "export", "manage"]


def _full_module_perms() -> dict[str, bool]:
    return {a: True for a in PERMISSION_ACTIONS}


def _empty_module_perms() -> dict[str, bool]:
    return {a: False for a in PERMISSION_ACTIONS}


DEFAULT_ROLE_PERMISSIONS: dict[str, dict[str, dict[str, bool]]] = {
    "OWNER": {m: _full_module_perms() for m in MODULES},
    "STAFF": {
        **{m: _empty_module_perms() for m in MODULES},
        "dashboard": {**_empty_module_perms(), "view": True},
        "orders": {**_empty_module_perms(), "view": True, "edit": True},
        "kitchen": {**_empty_module_perms(), "view": True},
        "delivery": {**_empty_module_perms(), "view": True},
        "customers": {**_empty_module_perms(), "view": True},
        "menu": {**_empty_module_perms(), "view": True},
        "inventory": {**_empty_module_perms(), "view": True},
    },
    "ORDER_MANAGER": {
        **{m: _empty_module_perms() for m in MODULES},
        "dashboard": {**_empty_module_perms(), "view": True},
        "orders": {**_empty_module_perms(), "view": True, "create": True, "edit": True, "approve": True, "export": True, "manage": True},
        "kitchen": {**_empty_module_perms(), "view": True},
        "delivery": {**_empty_module_perms(), "view": True, "manage": True},
        "customers": {**_empty_module_perms(), "view": True, "create": True, "edit": True, "delete": True, "export": True, "manage": True},
        "menu": {**_empty_module_perms(), "view": True},
        "inventory": {**_empty_module_perms(), "view": True},
        "finance": {**_empty_module_perms(), "view": True},
        "payments": {**_empty_module_perms(), "view": True, "create": True},
        "staff": {**_empty_module_perms(), "view": True},
        "reports": {**_empty_module_perms(), "view": True, "export": True},
        "whatsapp": {**_empty_module_perms(), "view": True},
    },
    "KITCHEN_STAFF": {
        **{m: _empty_module_perms() for m in MODULES},
        "dashboard": {**_empty_module_perms(), "view": True},
        "orders": {**_empty_module_perms(), "view": True},
        "kitchen": {**_empty_module_perms(), "view": True, "edit": True},
    },
    "DELIVERY_BOY": {
        **{m: _empty_module_perms() for m in MODULES},
        "dashboard": {**_empty_module_perms(), "view": True},
        "orders": {**_empty_module_perms(), "view": True},
        "delivery": {**_empty_module_perms(), "view": True, "edit": True},
        "customers": {**_empty_module_perms(), "view": True},
    },
}


def get_role_permissions(role) -> dict[str, dict[str, bool]]:
    if role is None:
        return {}
    if role.name == "OWNER":
        return DEFAULT_ROLE_PERMISSIONS["OWNER"]
    if role.permissions_json:
        try:
            parsed = json.loads(role.permissions_json)
            if isinstance(parsed, dict):
                return parsed
        except (ValueError, TypeError):
            pass
    return DEFAULT_ROLE_PERMISSIONS.get(role.name, {m: _empty_module_perms() for m in MODULES})


def has_permission(user: User, module: str, action: str = "view") -> bool:
    if not user or not user.is_active or not user.role:
        return False
    if user.role.name == "OWNER":
        return True
    perms = get_role_permissions(user.role)
    return bool(perms.get(module, {}).get(action, False))


def get_current_user(
    request: Request,
    token: str = Depends(oauth2_scheme),
    x_tenant_id: int | None = Header(default=None, alias="X-Tenant-ID"),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception

    session_id: str | None = payload.get("sid")
    if session_id:
        sess = db.query(UserSession).filter(UserSession.session_id == session_id).first()
        if not sess or sess.is_revoked:
            raise credentials_exception

    username: str | None = payload.get("sub")
    user_id: int | None = payload.get("uid")
    query = db.query(User).options(joinedload(User.role))
    if user_id:
        user = query.filter(User.id == user_id).first()
    elif username:
        user = query.filter(User.username == username).first()
    else:
        raise credentials_exception

    if user is None or not user.is_active:
        raise credentials_exception

    target_tenant_id = x_tenant_id or payload.get("tenant_id")
    if target_tenant_id:
        membership = (
            db.query(TenantUser)
            .filter(
                TenantUser.user_id == user.id,
                TenantUser.tenant_id == int(target_tenant_id),
                TenantUser.is_active == True,  # noqa: E712
            )
            .first()
        )
        if not membership:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied for the requested restaurant workspace.",
            )
        tenant = db.query(Tenant).filter(Tenant.id == membership.tenant_id).first()
        if tenant and tenant.status in ("SUSPENDED", "CANCELLED"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Restaurant account is suspended. Please contact support or renew subscription.",
            )
        if user.restaurant_id != membership.restaurant_id or user.role_id != membership.role_id:
            user.restaurant_id = membership.restaurant_id
            user.role_id = membership.role_id
            user.role = db.query(Role).filter(Role.id == membership.role_id).first()
    else:
        tenant = db.query(Tenant).filter(Tenant.restaurant_id == user.restaurant_id).first()
        if tenant and tenant.status in ("SUSPENDED", "CANCELLED"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Restaurant account is suspended. Please contact support or renew subscription.",
            )

    apply_rls_context(db, user.restaurant_id)
    request.state.tenant_restaurant_id = user.restaurant_id
    return user


def get_current_platform_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> PlatformAdmin:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Platform admin authentication required",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None or not payload.get("is_platform_admin"):
        raise credentials_exception

    admin_id = payload.get("platform_admin_id")
    if not admin_id:
        raise credentials_exception

    admin = db.query(PlatformAdmin).filter(PlatformAdmin.id == int(admin_id), PlatformAdmin.is_active == True).first()  # noqa: E712
    if not admin:
        raise credentials_exception
    return admin


def require_super_admin(admin: PlatformAdmin = Depends(get_current_platform_admin)) -> PlatformAdmin:
    if admin.role != "SUPER_ADMIN":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Super Admin access required")
    return admin


def require_owner(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role.name != "OWNER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owner access required",
        )
    return current_user


def require_staff_or_owner(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authorized staff or owner access required",
        )
    return current_user


def require_permission(module: str, action: str = "view"):
    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if not has_permission(current_user, module, action):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: {module}:{action}",
            )
        return current_user

    return _checker


def require_any_permission(*checks: tuple[str, str]):
    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if any(has_permission(current_user, mod, act) for mod, act in checks):
            return current_user
        needed = ", ".join(f"{m}:{a}" for m, a in checks)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Permission denied: requires one of [{needed}]",
        )

    return _checker
