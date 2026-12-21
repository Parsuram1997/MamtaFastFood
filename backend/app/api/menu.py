import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_any_permission, require_permission
from app.core.database import get_db
from app.models.auth import User
from app.models.menu import Category, Product, ProductVariant
from app.models.orders import OrderItem
from app.models.settings import RestaurantSettings
from app.schemas.menu import (
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    ProductCreate,
    ProductOut,
    ProductUpdate,
    VariantOut,
)

router = APIRouter(prefix="/api/menu", tags=["Menu Management"])

from app.core.config import settings as app_settings

UPLOAD_DIR = Path(app_settings.UPLOAD_DIR) / "products"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _to_product_out(p: Product) -> ProductOut:
    return ProductOut(
        id=p.id,
        category_id=p.category_id,
        category_name=p.category.name if p.category else None,
        name=p.name,
        description=p.description,
        short_description=p.short_description,
        detailed_description=p.detailed_description,
        food_type=p.food_type,
        serving_type=p.serving_type,
        preparation_time=p.preparation_time,
        price_paise=p.price_paise,
        discount_percent=p.discount_percent or 0,
        image_url=p.image_url,
        is_available=p.is_available,
        in_stock=p.in_stock,
        sort_order=p.sort_order,
        variants=[VariantOut.model_validate(v) for v in (p.variants or [])],
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


# --- Categories ---
@router.get("/categories", response_model=List[CategoryOut])
def list_categories(
    db: Session = Depends(get_db),
    _: User = Depends(require_any_permission(("menu", "view"), ("orders", "view"), ("orders", "create"))),
):
    return db.query(Category).order_by(Category.sort_order, Category.id).all()


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "create")),
):
    if db.query(Category).filter(Category.name == payload.name.strip()).first():
        raise HTTPException(status_code=400, detail="Category already exists")
    cat = Category(**payload.model_dump())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


@router.put("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "edit")),
):
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(cat, k, v)
    db.commit()
    db.refresh(cat)
    return cat


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "delete")),
):
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    if db.query(Product).filter(Product.category_id == category_id).first():
        raise HTTPException(status_code=400, detail="Cannot delete category with existing products")
    db.delete(cat)
    db.commit()


# --- Products ---
@router.get("/products", response_model=List[ProductOut])
def list_products(
    category_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(require_any_permission(("menu", "view"), ("orders", "view"), ("orders", "create"))),
):
    q = db.query(Product).options(joinedload(Product.category), joinedload(Product.variants))
    if category_id is not None:
        q = q.filter(Product.category_id == category_id)
    rows = q.order_by(Product.sort_order, Product.id).all()
    return [_to_product_out(p) for p in rows]


@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "create")),
):
    if not db.query(Category).filter(Category.id == payload.category_id).first():
        raise HTTPException(status_code=404, detail="Category not found")

    variants_in = payload.variants
    if not variants_in:
        variants_data = [{"variant_name": "Regular", "price_paise": payload.price_paise, "is_enabled": True, "sort_order": 0}]
    else:
        variants_data = [v.model_dump() for v in variants_in]

    enabled_prices = [v["price_paise"] for v in variants_data if v["is_enabled"]]
    if not enabled_prices:
        raise HTTPException(status_code=400, detail="At least one enabled variant is required")

    prod_data = payload.model_dump(exclude={"variants"})
    prod_data["price_paise"] = min(enabled_prices)
    if not prod_data.get("description") and prod_data.get("short_description"):
        prod_data["description"] = prod_data["short_description"]

    prod = Product(**prod_data)
    db.add(prod)
    db.flush()

    for idx, v in enumerate(variants_data):
        db.add(ProductVariant(product_id=prod.id, **{**v, "sort_order": v.get("sort_order", idx)}))

    db.commit()
    prod = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants))
        .filter(Product.id == prod.id)
        .first()
    )
    return _to_product_out(prod)


@router.put("/products/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "edit")),
):
    prod = db.query(Product).options(joinedload(Product.variants)).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    data = payload.model_dump(exclude_unset=True, exclude={"variants"})
    if "category_id" in data and not db.query(Category).filter(Category.id == data["category_id"]).first():
        raise HTTPException(status_code=404, detail="Category not found")
    for k, v in data.items():
        setattr(prod, k, v)

    if payload.variants is not None:
        enabled_prices = [v.price_paise for v in payload.variants if v.is_enabled]
        if not enabled_prices:
            raise HTTPException(status_code=400, detail="At least one enabled variant is required")
        db.query(ProductVariant).filter(ProductVariant.product_id == prod.id).delete()
        for idx, v in enumerate(payload.variants):
            db.add(ProductVariant(product_id=prod.id, **{**v.model_dump(), "sort_order": idx}))
        prod.price_paise = min(enabled_prices)

    db.commit()
    prod = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.variants))
        .filter(Product.id == prod.id)
        .first()
    )
    return _to_product_out(prod)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "delete")),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    if db.query(OrderItem).filter(OrderItem.product_id == product_id).first():
        raise HTTPException(
            status_code=400,
            detail="Cannot delete product with existing orders; disable it instead",
        )
    db.delete(prod)
    db.commit()


@router.post("/products/{product_id}/image", response_model=ProductOut)
def upload_product_image(
    product_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("menu", "edit")),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    ext = os.path.splitext(file.filename or "")[1].lower() or ".jpg"
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Unsupported image format")
    filename = f"prod_{product_id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = UPLOAD_DIR / filename
    with open(dest, "wb") as f:
        f.write(file.file.read())
    prod.image_url = f"/uploads/products/{filename}"
    db.commit()
    prod = db.query(Product).options(joinedload(Product.category)).filter(Product.id == prod.id).first()
    return _to_product_out(prod)


# --- AiSensy Live Menu Catalog ---
@router.get("/aisensy-catalog")
def get_aisensy_catalog(db: Session = Depends(get_db)):
    """Returns current restaurant open status and active, in-stock menu for AiSensy Flows."""
    settings_row = db.query(RestaurantSettings).first()
    categories = (
        db.query(Category)
        .filter(Category.is_active == True)  # noqa: E712
        .order_by(Category.sort_order, Category.id)
        .all()
    )
    products = (
        db.query(Product)
        .options(joinedload(Product.variants))
        .filter(Product.is_available == True, Product.in_stock == True)  # noqa: E712
        .order_by(Product.sort_order, Product.id)
        .all()
    )
    return {
        "restaurant_name": settings_row.restaurant_name if settings_row else "Mamta Fast Food Center",
        "is_open": settings_row.is_open if settings_row else True,
        "categories": [{"id": c.id, "name": c.name} for c in categories],
        "products": [
            {
                "id": p.id,
                "category_id": p.category_id,
                "name": p.name,
                "short_description": p.short_description or p.description,
                "food_type": p.food_type,
                "serving_type": p.serving_type,
                "price_paise": p.price_paise,
                "price_inr": round(p.price_paise / 100, 2),
                "variants": [
                    {
                        "id": v.id,
                        "variant_name": v.variant_name,
                        "price_paise": v.price_paise,
                        "price_inr": round(v.price_paise / 100, 2),
                    }
                    for v in (p.variants or [])
                    if v.is_enabled
                ],
            }
            for p in products
        ],
    }
