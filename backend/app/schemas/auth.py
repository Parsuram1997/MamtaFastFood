from datetime import datetime
from typing import Optional
from pydantic import BaseModel


class LoginRequest(BaseModel):
    username: str
    password: str


class RoleOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None

    model_config = {"from_attributes": True}


class TenantMembershipOut(BaseModel):
    tenant_id: int
    restaurant_id: int
    name: str
    slug: str
    status: str
    role_name: str
    is_default: bool = False


class UserOut(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    full_name: str
    phone: Optional[str] = None
    restaurant_id: Optional[int] = None
    is_active: bool
    role: RoleOut
    permissions: dict[str, dict[str, bool]] = {}
    tenants: list[TenantMembershipOut] = []
    last_login_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class OtpRequestIn(BaseModel):
    phone: str
    purpose: str = "LOGIN"  # LOGIN, PLATFORM_LOGIN, SIGNUP, CUSTOMER_LOGIN


class OtpVerifyIn(BaseModel):
    phone: str
    otp: str
    purpose: str = "LOGIN"
    tenant_id: Optional[int] = None


class SwitchTenantIn(BaseModel):
    tenant_id: int
