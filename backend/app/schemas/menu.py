from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class CategoryBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = None
    sort_order: int = 0
    is_active: bool = True


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None


class CategoryOut(CategoryBase):
    id: int
    created_at: datetime

    model_config = {"from_attributes": True}


class VariantIn(BaseModel):
    variant_name: str = Field(..., min_length=1, max_length=80)
    price_paise: int = Field(..., ge=0)
    discount_percent: int = Field(0, ge=0, le=90)
    is_enabled: bool = True
    sort_order: int = 0


class VariantOut(VariantIn):
    id: int
    product_id: int

    model_config = {"from_attributes": True}


class ProductBase(BaseModel):
    category_id: int
    name: str = Field(..., min_length=1, max_length=150)
    description: Optional[str] = None
    short_description: Optional[str] = None
    detailed_description: Optional[str] = None
    food_type: str = Field("NON_VEG", pattern="^(VEG|NON_VEG|EGG)$")
    serving_type: str = Field("SINGLE", pattern="^(SINGLE|HALF_FULL|CUSTOM)$")
    preparation_time: int = Field(15, ge=1)
    price_paise: int = Field(0, ge=0)
    discount_percent: int = Field(0, ge=0, le=90)
    image_url: Optional[str] = None
    is_available: bool = True
    in_stock: bool = True
    sort_order: int = 0


class ProductCreate(ProductBase):
    variants: Optional[List[VariantIn]] = None


class ProductUpdate(BaseModel):
    category_id: Optional[int] = None
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    description: Optional[str] = None
    short_description: Optional[str] = None
    detailed_description: Optional[str] = None
    food_type: Optional[str] = Field(None, pattern="^(VEG|NON_VEG|EGG)$")
    serving_type: Optional[str] = Field(None, pattern="^(SINGLE|HALF_FULL|CUSTOM)$")
    preparation_time: Optional[int] = Field(None, ge=1)
    price_paise: Optional[int] = Field(None, ge=0)
    discount_percent: Optional[int] = Field(None, ge=0, le=90)
    image_url: Optional[str] = None
    is_available: Optional[bool] = None
    in_stock: Optional[bool] = None
    sort_order: Optional[int] = None
    variants: Optional[List[VariantIn]] = None


class ProductOut(ProductBase):
    id: int
    category_name: Optional[str] = None
    variants: List[VariantOut] = []
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
