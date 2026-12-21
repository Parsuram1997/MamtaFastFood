from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_role_permissions, require_owner
from app.core.database import get_db
from app.core.security import create_access_token, verify_password
from app.models.auth import AuditLog, User
from app.schemas.auth import LoginRequest, TokenResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _build_user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    out.permissions = get_role_permissions(user.role)
    return out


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

    user.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            user_id=user.id,
            action="USER_LOGIN",
            entity_type="User",
            entity_id=str(user.id),
            details=f"Logged in as {user.role.name}",
            ip_address=request.client.host if request.client else None,
        )
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(data={"sub": user.username, "role": user.role.name})
    return TokenResponse(access_token=token, user=_build_user_out(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return _build_user_out(current_user)


@router.get("/owner-check")
def owner_only_check(current_user: User = Depends(require_owner)):
    return {"status": "ok", "role": current_user.role.name}
