from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_owner
from app.core.database import get_db
from app.core.security import get_password_hash
from app.models.auth import AuditLog, Role, Staff, User

router = APIRouter(prefix="/api/staff", tags=["Staff Management"])


class StaffCreateIn(BaseModel):
    username: str = Field(..., min_length=3, max_length=80)
    full_name: str = Field(..., min_length=1, max_length=120)
    phone: Optional[str] = None
    email: Optional[str] = None
    password: str = Field(..., min_length=6)
    role_name: str = Field("STAFF", pattern="^(OWNER|STAFF)$")
    employee_code: str = Field(..., min_length=2, max_length=30)
    designation: str = "Staff"


class StaffUpdateIn(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None
    role_name: Optional[str] = Field(None, pattern="^(OWNER|STAFF)$")
    designation: Optional[str] = None


class PasswordResetIn(BaseModel):
    new_password: str = Field(..., min_length=6)


class StaffOut(BaseModel):
    id: int
    username: str
    full_name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    is_active: bool
    role_name: str
    employee_code: Optional[str] = None
    designation: Optional[str] = None
    last_login_at: Optional[datetime] = None


class ActivityOut(BaseModel):
    id: int
    username: Optional[str] = None
    action: str
    details: Optional[str] = None
    created_at: datetime


@router.get("", response_model=List[StaffOut])
def list_staff(db: Session = Depends(get_db), _: User = Depends(require_owner)):
    users = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.staff_profile))
        .order_by(User.id)
        .all()
    )
    return [
        StaffOut(
            id=u.id,
            username=u.username,
            full_name=u.full_name,
            phone=u.phone,
            email=u.email,
            is_active=u.is_active,
            role_name=u.role.name,
            employee_code=u.staff_profile.employee_code if u.staff_profile else None,
            designation=u.staff_profile.designation if u.staff_profile else "Owner",
            last_login_at=u.last_login_at,
        )
        for u in users
    ]


@router.post("", response_model=StaffOut, status_code=status.HTTP_201_CREATED)
def create_staff(
    payload: StaffCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    if db.query(User).filter(User.username == payload.username.strip()).first():
        raise HTTPException(status_code=400, detail="Username already exists")
    if db.query(Staff).filter(Staff.employee_code == payload.employee_code.strip()).first():
        raise HTTPException(status_code=400, detail="Employee code already exists")

    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")

    user = User(
        username=payload.username.strip(),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        email=payload.email,
        hashed_password=get_password_hash(payload.password),
        role_id=role.id,
        is_active=True,
    )
    db.add(user)
    db.flush()

    staff = Staff(
        user_id=user.id,
        employee_code=payload.employee_code.strip(),
        designation=payload.designation,
    )
    db.add(staff)
    db.add(
        AuditLog(
            user_id=current_user.id,
            action="STAFF_CREATED",
            entity_type="User",
            entity_id=str(user.id),
            details=f"Created {user.username} ({role.name})",
        )
    )
    db.commit()
    db.refresh(user)
    return StaffOut(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        phone=user.phone,
        email=user.email,
        is_active=user.is_active,
        role_name=role.name,
        employee_code=staff.employee_code,
        designation=staff.designation,
        last_login_at=user.last_login_at,
    )


@router.put("/{user_id}", response_model=StaffOut)
def update_staff(
    user_id: int,
    payload: StaffUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.staff_profile))
        .filter(User.id == user_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.role_name is not None:
        role = db.query(Role).filter(Role.name == payload.role_name).first()
        if role:
            user.role_id = role.id
    if payload.designation is not None and user.staff_profile:
        user.staff_profile.designation = payload.designation

    db.add(
        AuditLog(
            user_id=current_user.id,
            action="STAFF_UPDATED",
            entity_type="User",
            entity_id=str(user.id),
            details=f"Updated {user.username}",
        )
    )
    db.commit()
    db.refresh(user)
    return StaffOut(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        phone=user.phone,
        email=user.email,
        is_active=user.is_active,
        role_name=user.role.name,
        employee_code=user.staff_profile.employee_code if user.staff_profile else None,
        designation=user.staff_profile.designation if user.staff_profile else "Owner",
        last_login_at=user.last_login_at,
    )


@router.patch("/{user_id}/reset-password")
def reset_staff_password(
    user_id: int,
    payload: PasswordResetIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.hashed_password = get_password_hash(payload.new_password)
    db.add(
        AuditLog(
            user_id=current_user.id,
            action="PASSWORD_RESET",
            entity_type="User",
            entity_id=str(user.id),
            details=f"Reset password for {user.username}",
        )
    )
    db.commit()
    return {"status": "ok"}


@router.get("/activity", response_model=List[ActivityOut])
def get_staff_activity(db: Session = Depends(get_db), _: User = Depends(require_owner)):
    logs = (
        db.query(AuditLog)
        .options(joinedload(AuditLog.user))
        .order_by(AuditLog.created_at.desc())
        .limit(30)
        .all()
    )
    return [
        ActivityOut(
            id=l.id,
            username=l.user.username if l.user else None,
            action=l.action,
            details=l.details,
            created_at=l.created_at,
        )
        for l in logs
    ]
