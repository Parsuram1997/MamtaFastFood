import json
import os
import uuid
from datetime import datetime
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import (
    MODULES,
    PERMISSION_ACTIONS,
    get_role_permissions,
    require_owner,
    require_permission,
)
from app.core.database import get_db
from app.core.security import get_password_hash
from app.models.auth import AuditLog, Role, Staff, User

router = APIRouter(prefix="/api/staff", tags=["Staff Management"])

from app.core.config import settings as app_settings

UPLOAD_DIR = os.path.join(app_settings.UPLOAD_DIR, "staff")
os.makedirs(UPLOAD_DIR, exist_ok=True)


def log_audit(
    db: Session,
    actor: Optional[User],
    action: str,
    module: str,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    previous_value: Optional[str] = None,
    new_value: Optional[str] = None,
    details: Optional[str] = None,
) -> None:
    db.add(
        AuditLog(
            user_id=actor.id if actor else None,
            staff_name=actor.full_name if actor else "System",
            action=action,
            module=module,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            previous_value=previous_value,
            new_value=new_value,
            details=details,
        )
    )


def _generate_employee_code(db: Session) -> str:
    count = db.query(Staff).count() + 1
    while True:
        code = f"EMP-{count:03d}"
        if not db.query(Staff).filter(Staff.employee_code == code).first():
            return code
        count += 1


class StaffCreateIn(BaseModel):
    username: str = Field(..., min_length=3, max_length=80)
    full_name: str = Field(..., min_length=1, max_length=120)
    phone: Optional[str] = None
    email: Optional[str] = None
    password: str = Field(..., min_length=6)
    role_name: str = Field("STAFF", min_length=2, max_length=50)
    employee_code: Optional[str] = Field(None, max_length=30)
    designation: str = "Staff"
    department: str = "Operations"
    joining_date: Optional[str] = None
    address: Optional[str] = None
    photo_url: Optional[str] = None
    is_active: bool = True


class StaffUpdateIn(BaseModel):
    username: Optional[str] = Field(None, min_length=3, max_length=80)
    full_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    is_active: Optional[bool] = None
    role_name: Optional[str] = None
    designation: Optional[str] = None
    department: Optional[str] = None
    joining_date: Optional[str] = None
    address: Optional[str] = None
    photo_url: Optional[str] = None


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
    role_id: int
    employee_code: Optional[str] = None
    designation: Optional[str] = None
    department: Optional[str] = None
    joining_date: Optional[str] = None
    address: Optional[str] = None
    photo_url: Optional[str] = None
    last_login_at: Optional[datetime] = None
    created_at: Optional[datetime] = None


class StaffStatsOut(BaseModel):
    total_staff: int
    active_staff: int
    inactive_staff: int
    total_roles: int


class RoleCreateIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=50)
    description: Optional[str] = None
    permissions: dict[str, dict[str, bool]] = Field(default_factory=dict)


class RoleUpdateIn(BaseModel):
    description: Optional[str] = None
    permissions: Optional[dict[str, dict[str, bool]]] = None


class RoleOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    is_system: bool = False
    user_count: int = 0
    permissions: dict[str, dict[str, bool]]


class ActivityOut(BaseModel):
    id: int
    user_id: Optional[int] = None
    staff_name: Optional[str] = None
    username: Optional[str] = None
    action: str
    module: Optional[str] = None
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    previous_value: Optional[str] = None
    new_value: Optional[str] = None
    details: Optional[str] = None
    created_at: datetime


def _to_staff_out(u: User) -> StaffOut:
    return StaffOut(
        id=u.id,
        username=u.username,
        full_name=u.full_name,
        phone=u.phone,
        email=u.email,
        is_active=u.is_active,
        role_name=u.role.name if u.role else "STAFF",
        role_id=u.role_id,
        employee_code=u.staff_profile.employee_code if u.staff_profile else None,
        designation=u.staff_profile.designation if u.staff_profile else None,
        department=u.staff_profile.department if u.staff_profile else "Operations",
        joining_date=u.staff_profile.joining_date if u.staff_profile else None,
        address=u.staff_profile.address if u.staff_profile else None,
        photo_url=u.staff_profile.photo_url if u.staff_profile else None,
        last_login_at=u.last_login_at,
        created_at=u.created_at,
    )


@router.get("/stats", response_model=StaffStatsOut)
def get_staff_stats(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("staff", "view")),
):
    total_staff = db.query(User).count()
    active_staff = db.query(User).filter(User.is_active.is_(True)).count()
    inactive_staff = total_staff - active_staff
    total_roles = db.query(Role).count()
    return StaffStatsOut(
        total_staff=total_staff,
        active_staff=active_staff,
        inactive_staff=inactive_staff,
        total_roles=total_roles,
    )


@router.get("/roles", response_model=List[RoleOut])
def list_roles(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("staff", "view")),
):
    roles = db.query(Role).order_by(Role.id.asc()).all()
    result = []
    for r in roles:
        cnt = db.query(User).filter(User.role_id == r.id).count()
        result.append(
            RoleOut(
                id=r.id,
                name=r.name,
                description=r.description,
                is_system=bool(r.is_system),
                user_count=cnt,
                permissions=get_role_permissions(r),
            )
        )
    return result


@router.post("/roles", response_model=RoleOut, status_code=status.HTTP_201_CREATED)
def create_role(
    payload: RoleCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    clean_name = payload.name.strip().upper().replace(" ", "_")
    if db.query(Role).filter(Role.name == clean_name).first():
        raise HTTPException(status_code=400, detail="Role already exists")

    role = Role(
        name=clean_name,
        description=payload.description,
        permissions_json=json.dumps(payload.permissions),
        is_system=False,
    )
    db.add(role)
    db.flush()
    log_audit(
        db,
        current_user,
        action="ROLE_CREATED",
        module="staff",
        entity_type="role",
        entity_id=str(role.id),
        new_value=clean_name,
        details=f"Created role {clean_name}",
    )
    db.commit()
    db.refresh(role)
    return RoleOut(
        id=role.id,
        name=role.name,
        description=role.description,
        is_system=False,
        user_count=0,
        permissions=get_role_permissions(role),
    )


@router.patch("/roles/{role_id}", response_model=RoleOut)
def update_role(
    role_id: int,
    payload: RoleUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")

    if role.name == "OWNER":
        raise HTTPException(status_code=403, detail="Owner permissions cannot be modified or removed")

    prev_perms = role.permissions_json
    if payload.description is not None:
        role.description = payload.description
    if payload.permissions is not None:
        role.permissions_json = json.dumps(payload.permissions)

    log_audit(
        db,
        current_user,
        action="ROLE_UPDATED",
        module="staff",
        entity_type="role",
        entity_id=str(role.id),
        previous_value=prev_perms,
        new_value=role.permissions_json,
        details=f"Updated permissions for {role.name}",
    )
    db.commit()
    db.refresh(role)
    cnt = db.query(User).filter(User.role_id == role.id).count()
    return RoleOut(
        id=role.id,
        name=role.name,
        description=role.description,
        is_system=bool(role.is_system),
        user_count=cnt,
        permissions=get_role_permissions(role),
    )


@router.delete("/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_role(
    role_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_owner),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system or role.name == "OWNER":
        raise HTTPException(status_code=403, detail="System roles cannot be deleted")
    assigned_cnt = db.query(User).filter(User.role_id == role.id).count()
    if assigned_cnt > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete role with {assigned_cnt} assigned user(s); reassign them first",
        )
    log_audit(
        db,
        current_user,
        action="ROLE_DELETED",
        module="staff",
        entity_type="role",
        entity_id=str(role.id),
        previous_value=role.name,
        details=f"Deleted custom role {role.name}",
    )
    db.delete(role)
    db.commit()


@router.get("/permissions/schema")
def get_permissions_schema(_: User = Depends(require_permission("staff", "view"))):
    return {"modules": MODULES, "actions": PERMISSION_ACTIONS}


@router.get("", response_model=List[StaffOut])
def list_staff(
    search: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("staff", "view")),
):
    users = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.staff_profile))
        .all()
    )

    items = [_to_staff_out(u) for u in users]

    if search:
        q = search.strip().lower()
        items = [
            i
            for i in items
            if q in i.full_name.lower()
            or q in i.username.lower()
            or (i.phone and q in i.phone.lower())
            or (i.employee_code and q in i.employee_code.lower())
        ]
    if role:
        items = [i for i in items if i.role_name.upper() == role.strip().upper()]
    if department:
        items = [i for i in items if (i.department or "").lower() == department.strip().lower()]
    if status_filter == "active":
        items = [i for i in items if i.is_active]
    elif status_filter == "inactive":
        items = [i for i in items if not i.is_active]

    reverse = sort_dir.lower() == "desc"
    if sort_by == "name":
        items.sort(key=lambda x: x.full_name.lower(), reverse=reverse)
    elif sort_by == "joining_date":
        items.sort(key=lambda x: x.joining_date or "", reverse=reverse)
    else:
        items.sort(key=lambda x: x.id, reverse=reverse)

    return items


@router.post("", response_model=StaffOut, status_code=status.HTTP_201_CREATED)
def create_staff(
    payload: StaffCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("staff", "create")),
):
    if db.query(User).filter(User.username == payload.username).first():
        raise HTTPException(status_code=400, detail="Username already exists")

    emp_code = payload.employee_code.strip() if payload.employee_code else _generate_employee_code(db)
    if db.query(Staff).filter(Staff.employee_code == emp_code).first():
        raise HTTPException(status_code=400, detail="Employee code already exists")

    role_name = payload.role_name.strip().upper()
    role = db.query(Role).filter(Role.name == role_name).first()
    if not role:
        raise HTTPException(status_code=400, detail=f"Invalid role: {role_name}")

    user = User(
        username=payload.username.strip(),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        email=payload.email,
        hashed_password=get_password_hash(payload.password),
        role_id=role.id,
        is_active=payload.is_active,
    )
    db.add(user)
    db.flush()

    staff = Staff(
        user_id=user.id,
        employee_code=emp_code,
        designation=payload.designation,
        department=payload.department,
        joining_date=payload.joining_date,
        address=payload.address,
        photo_url=payload.photo_url,
    )
    db.add(staff)
    log_audit(
        db,
        current_user,
        action="STAFF_CREATED",
        module="staff",
        entity_type="user",
        entity_id=str(user.id),
        new_value=f"{user.username} ({role.name})",
        details=f"Created staff {user.full_name} ({emp_code}) as {role.name}",
    )
    db.commit()
    db.refresh(user)
    return _to_staff_out(user)


@router.post("/{user_id}/photo", response_model=StaffOut)
async def upload_staff_photo(
    user_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("staff", "edit")),
):
    user = db.query(User).options(joinedload(User.role), joinedload(User.staff_profile)).filter(User.id == user_id).first()
    if not user or not user.staff_profile:
        raise HTTPException(status_code=404, detail="Staff member not found")

    ext = os.path.splitext(file.filename or "photo.png")[1].lower() or ".png"
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, or WEBP images allowed")

    filename = f"staff_{user_id}_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)
    content = await file.read()
    with open(filepath, "wb") as f:
        f.write(content)

    user.staff_profile.photo_url = f"/uploads/staff/{filename}"
    log_audit(
        db,
        current_user,
        action="STAFF_PHOTO_UPDATED",
        module="staff",
        entity_type="user",
        entity_id=str(user.id),
        new_value=user.staff_profile.photo_url,
        details=f"Updated photo for {user.username}",
    )
    db.commit()
    db.refresh(user)
    return _to_staff_out(user)


@router.patch("/{user_id}", response_model=StaffOut)
@router.put("/{user_id}", response_model=StaffOut)
def update_staff(
    user_id: int,
    payload: StaffUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("staff", "edit")),
):
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.staff_profile))
        .filter(User.id == user_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Staff user not found")

    if payload.username is not None:
        new_uname = payload.username.strip()
        if new_uname != user.username:
            if db.query(User).filter(User.username == new_uname, User.id != user.id).first():
                raise HTTPException(status_code=400, detail="Username already exists")
            user.username = new_uname
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.email is not None:
        user.email = payload.email
    if payload.is_active is not None:
        if user.id == current_user.id and not payload.is_active:
            raise HTTPException(status_code=400, detail="Cannot deactivate your own account")
        prev_status = "Active" if user.is_active else "Inactive"
        new_status = "Active" if payload.is_active else "Inactive"
        user.is_active = payload.is_active
        if prev_status != new_status:
            log_audit(
                db,
                current_user,
                action="STAFF_STATUS_CHANGED",
                module="staff",
                entity_type="user",
                entity_id=str(user.id),
                previous_value=prev_status,
                new_value=new_status,
                details=f"{user.username} status changed from {prev_status} to {new_status}",
            )

    if payload.role_name is not None:
        prev_role = user.role.name if user.role else ""
        if user.role and user.role.name == "OWNER" and current_user.role.name != "OWNER":
            raise HTTPException(status_code=403, detail="Only Owner can modify an Owner account")
        role = db.query(Role).filter(Role.name == payload.role_name.strip().upper()).first()
        if role:
            user.role_id = role.id
            if prev_role != role.name:
                log_audit(
                    db,
                    current_user,
                    action="STAFF_ROLE_CHANGED",
                    module="staff",
                    entity_type="user",
                    entity_id=str(user.id),
                    previous_value=prev_role,
                    new_value=role.name,
                    details=f"{user.username} role changed from {prev_role} to {role.name}",
                )

    if not user.staff_profile and any(
        v is not None for v in (payload.designation, payload.department, payload.joining_date, payload.address, payload.photo_url)
    ):
        emp_code = _generate_employee_code(db)
        user.staff_profile = Staff(user_id=user.id, employee_code=emp_code)
        db.add(user.staff_profile)

    if user.staff_profile:
        if payload.designation is not None:
            user.staff_profile.designation = payload.designation
        if payload.department is not None:
            user.staff_profile.department = payload.department
        if payload.joining_date is not None:
            user.staff_profile.joining_date = payload.joining_date
        if payload.address is not None:
            user.staff_profile.address = payload.address
        if payload.photo_url is not None:
            user.staff_profile.photo_url = payload.photo_url

    log_audit(
        db,
        current_user,
        action="STAFF_UPDATED",
        module="staff",
        entity_type="user",
        entity_id=str(user.id),
        details=f"Updated staff {user.username}",
    )
    db.commit()
    db.refresh(user)
    return _to_staff_out(user)


@router.post("/{user_id}/reset-password")
@router.patch("/{user_id}/reset-password")
def reset_staff_password(
    user_id: int,
    payload: PasswordResetIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("staff", "manage")),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff user not found")

    user.hashed_password = get_password_hash(payload.new_password)
    log_audit(
        db,
        current_user,
        action="PASSWORD_RESET",
        module="staff",
        entity_type="user",
        entity_id=str(user.id),
        details=f"Reset password for {user.username}",
    )
    db.commit()
    return {"message": "Password reset successfully"}


@router.delete("/{user_id}")
def delete_staff(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("staff", "delete")),
):
    user = db.query(User).options(joinedload(User.role)).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Staff user not found")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")
    if user.role and user.role.name == "OWNER":
        raise HTTPException(status_code=403, detail="Owner account cannot be deleted")

    uname = user.username
    log_audit(
        db,
        current_user,
        action="STAFF_DELETED",
        module="staff",
        entity_type="user",
        entity_id=str(user.id),
        previous_value=uname,
        details=f"Deleted staff {user.full_name} ({uname})",
    )
    db.delete(user)
    db.commit()
    return {"message": "Staff deleted successfully"}


@router.get("/activity", response_model=List[ActivityOut])
@router.get("/audit-logs", response_model=List[ActivityOut])
def get_staff_activity(
    user_id: Optional[int] = Query(None),
    module: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    limit: int = Query(100, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("staff", "view")),
):
    query = db.query(AuditLog).options(joinedload(AuditLog.user))
    if user_id is not None:
        query = query.filter(AuditLog.user_id == user_id)
    if module:
        query = query.filter(AuditLog.module == module)
    if action:
        query = query.filter(AuditLog.action == action)

    logs = query.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [
        ActivityOut(
            id=log.id,
            user_id=log.user_id,
            staff_name=log.staff_name or (log.user.full_name if log.user else "System"),
            username=log.user.username if log.user else None,
            action=log.action,
            module=log.module,
            entity_type=log.entity_type,
            entity_id=log.entity_id,
            previous_value=log.previous_value,
            new_value=log.new_value,
            details=log.details,
            created_at=log.created_at,
        )
        for log in logs
    ]
