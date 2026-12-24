from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.auth import utcnow


class InventoryCategory(Base):
    __tablename__ = "inventory_categories"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(100), nullable=False, index=True)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class InventoryUnit(Base):
    __tablename__ = "inventory_units"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(60), nullable=False)
    short_name = Column(String(20), nullable=False)
    unit_type = Column(String(20), nullable=False, default="QUANTITY")  # WEIGHT, VOLUME, QUANTITY
    is_base = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class UnitConversion(Base):
    __tablename__ = "unit_conversions"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    from_unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="CASCADE"), nullable=False, index=True)
    to_unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="CASCADE"), nullable=False, index=True)
    factor = Column(Float, nullable=False, default=1.0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    from_unit = relationship("InventoryUnit", foreign_keys=[from_unit_id])
    to_unit = relationship("InventoryUnit", foreign_keys=[to_unit_id])


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(150), nullable=False, index=True)
    business_name = Column(String(180), nullable=True)
    mobile_number = Column(String(25), nullable=False)
    whatsapp_number = Column(String(25), nullable=True)
    address = Column(Text, nullable=True)
    gstin = Column(String(30), nullable=True)
    opening_balance_paise = Column(Integer, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class InventoryItem(Base):
    __tablename__ = "inventory_items"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(150), nullable=False, index=True)
    item_code = Column(String(50), nullable=True, index=True)
    category_id = Column(Integer, ForeignKey("inventory_categories.id", ondelete="SET NULL"), nullable=True, index=True)
    image_url = Column(String(500), nullable=True)
    description = Column(Text, nullable=True)
    base_unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="SET NULL"), nullable=True)
    purchase_unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="SET NULL"), nullable=True)
    conversion_factor = Column(Float, default=1.0, nullable=False)
    purchase_price_paise = Column(Integer, default=0, nullable=False)
    average_cost_paise = Column(Integer, default=0, nullable=False)
    opening_stock = Column(Float, default=0.0, nullable=False)
    current_stock = Column(Float, default=0.0, nullable=False)
    min_stock = Column(Float, default=0.0, nullable=False)
    max_stock = Column(Float, default=0.0, nullable=False)
    reorder_level = Column(Float, default=0.0, nullable=False)
    preferred_supplier_id = Column(Integer, ForeignKey("suppliers.id", ondelete="SET NULL"), nullable=True)
    expiry_tracking = Column(Boolean, default=False, nullable=False)
    status = Column(String(20), default="ACTIVE", nullable=False, index=True)  # ACTIVE, ARCHIVED
    # Legacy compatibility columns
    unit = Column(String(30), nullable=False, default="kg")
    quantity = Column(Integer, nullable=False, default=0)
    min_threshold = Column(Integer, nullable=False, default=0)
    notes = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    category = relationship("InventoryCategory")
    base_unit = relationship("InventoryUnit", foreign_keys=[base_unit_id])
    purchase_unit = relationship("InventoryUnit", foreign_keys=[purchase_unit_id])
    preferred_supplier = relationship("Supplier")


class InventoryBatch(Base):
    __tablename__ = "inventory_batches"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"), nullable=False, index=True)
    purchase_id = Column(Integer, ForeignKey("purchases.id", ondelete="SET NULL"), nullable=True)
    batch_number = Column(String(60), nullable=True)
    initial_qty = Column(Float, default=0.0, nullable=False)
    remaining_qty = Column(Float, default=0.0, nullable=False)
    cost_per_unit_paise = Column(Integer, default=0, nullable=False)
    expiry_date = Column(DateTime(timezone=True), nullable=True)
    received_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    item = relationship("InventoryItem")


class Purchase(Base):
    __tablename__ = "purchases"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id", ondelete="RESTRICT"), nullable=False, index=True)
    invoice_number = Column(String(80), nullable=False, index=True)
    purchase_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    status = Column(String(30), default="PENDING", nullable=False, index=True)  # PENDING, RECEIVED, PARTIAL_RETURN, RETURNED, CANCELLED
    subtotal_paise = Column(Integer, default=0, nullable=False)
    discount_paise = Column(Integer, default=0, nullable=False)
    gst_paise = Column(Integer, default=0, nullable=False)
    additional_charges_paise = Column(Integer, default=0, nullable=False)
    grand_total_paise = Column(Integer, default=0, nullable=False)
    paid_amount_paise = Column(Integer, default=0, nullable=False)
    balance_paise = Column(Integer, default=0, nullable=False)
    payment_method = Column(String(30), default="CASH", nullable=False)
    payment_status = Column(String(20), default="UNPAID", nullable=False)  # UNPAID, PARTIAL, PAID
    invoice_attachment_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    stock_received = Column(Boolean, default=False, nullable=False)
    received_at = Column(DateTime(timezone=True), nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    supplier = relationship("Supplier")
    items = relationship("PurchaseItem", back_populates="purchase", cascade="all, delete-orphan")


class PurchaseItem(Base):
    __tablename__ = "purchase_items"

    id = Column(Integer, primary_key=True, index=True)
    purchase_id = Column(Integer, ForeignKey("purchases.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True)
    quantity = Column(Float, nullable=False, default=0.0)
    unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="SET NULL"), nullable=True)
    unit_factor = Column(Float, nullable=False, default=1.0)
    base_quantity = Column(Float, nullable=False, default=0.0)
    rate_paise = Column(Integer, nullable=False, default=0)
    discount_paise = Column(Integer, nullable=False, default=0)
    gst_paise = Column(Integer, nullable=False, default=0)
    total_paise = Column(Integer, nullable=False, default=0)
    returned_quantity = Column(Float, nullable=False, default=0.0)
    expiry_date = Column(DateTime(timezone=True), nullable=True)

    purchase = relationship("Purchase", back_populates="items")
    item = relationship("InventoryItem")
    unit = relationship("InventoryUnit")


class SupplierPayment(Base):
    __tablename__ = "supplier_payments"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False, index=True)
    purchase_id = Column(Integer, ForeignKey("purchases.id", ondelete="SET NULL"), nullable=True, index=True)
    amount_paise = Column(Integer, nullable=False)
    payment_method = Column(String(30), default="CASH", nullable=False)
    payment_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    reference_no = Column(String(100), nullable=True)
    notes = Column(Text, nullable=True)
    recorded_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    supplier = relationship("Supplier")


class Recipe(Base):
    __tablename__ = "recipes"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    variant_id = Column(Integer, ForeignKey("product_variants.id", ondelete="CASCADE"), nullable=True, index=True)
    yield_qty = Column(Float, default=1.0, nullable=False)
    expected_wastage_percent = Column(Float, default=0.0, nullable=False)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    product = relationship("Product")
    variant = relationship("ProductVariant")
    ingredients = relationship("RecipeIngredient", back_populates="recipe", cascade="all, delete-orphan")


class RecipeIngredient(Base):
    __tablename__ = "recipe_ingredients"

    id = Column(Integer, primary_key=True, index=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True)
    quantity = Column(Float, nullable=False, default=0.0)
    unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="SET NULL"), nullable=True)
    conversion_to_base = Column(Float, nullable=False, default=1.0)

    recipe = relationship("Recipe", back_populates="ingredients")
    item = relationship("InventoryItem")
    unit = relationship("InventoryUnit")


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"), nullable=False, index=True)
    transaction_type = Column(String(40), nullable=False, index=True)
    # OPENING_STOCK, PURCHASE_IN, PURCHASE_RETURN, ORDER_CONSUMPTION, WASTAGE, MANUAL_ADJUSTMENT, RESERVATION, RESERVATION_RELEASE
    stock_in = Column(Float, default=0.0, nullable=False)
    stock_out = Column(Float, default=0.0, nullable=False)
    previous_balance = Column(Float, default=0.0, nullable=False)
    new_balance = Column(Float, default=0.0, nullable=False)
    cost_paise = Column(Integer, default=0, nullable=False)
    reference_type = Column(String(40), nullable=True, index=True)
    reference_id = Column(String(80), nullable=True, index=True)
    notes = Column(Text, nullable=True)
    performed_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    item = relationship("InventoryItem")
    performed_by = relationship("User")


class StockReservation(Base):
    __tablename__ = "stock_reservations"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"), nullable=False, index=True)
    quantity = Column(Float, nullable=False, default=0.0)
    status = Column(String(20), default="RESERVED", nullable=False, index=True)  # RESERVED, CONSUMED, RELEASED
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class WastageRecord(Base):
    __tablename__ = "wastage_records"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True)
    quantity = Column(Float, nullable=False)
    unit_id = Column(Integer, ForeignKey("inventory_units.id", ondelete="SET NULL"), nullable=True)
    base_quantity = Column(Float, nullable=False)
    reason = Column(String(40), nullable=False)  # EXPIRED, SPOILED, KITCHEN_PREP, BURNT, DAMAGED, QUALITY_REJECTION, OTHER
    wastage_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    cost_paise = Column(Integer, default=0, nullable=False)
    employee_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), default="APPROVED", nullable=False)  # PENDING, APPROVED, REJECTED
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    item = relationship("InventoryItem")
    unit = relationship("InventoryUnit")
    employee = relationship("User", foreign_keys=[employee_id])


class StockAdjustment(Base):
    __tablename__ = "stock_adjustments"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True)
    adjustment_type = Column(String(30), nullable=False)  # INCREASE, DECREASE, CORRECT, OPENING
    previous_stock = Column(Float, nullable=False, default=0.0)
    new_stock = Column(Float, nullable=False, default=0.0)
    difference = Column(Float, nullable=False, default=0.0)
    reason = Column(String(120), nullable=False)
    employee_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), default="APPROVED", nullable=False)  # PENDING, APPROVED, REJECTED
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes = Column(Text, nullable=True)
    adjustment_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    item = relationship("InventoryItem")
    employee = relationship("User", foreign_keys=[employee_id])


class StockAudit(Base):
    __tablename__ = "stock_audits"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    audit_number = Column(String(50), nullable=False, index=True)
    audit_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    status = Column(String(20), default="DRAFT", nullable=False, index=True)  # DRAFT, SUBMITTED, APPROVED, REJECTED
    notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    items = relationship("StockAuditItem", back_populates="audit", cascade="all, delete-orphan")


class StockAuditItem(Base):
    __tablename__ = "stock_audit_items"

    id = Column(Integer, primary_key=True, index=True)
    audit_id = Column(Integer, ForeignKey("stock_audits.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True)
    system_stock = Column(Float, nullable=False, default=0.0)
    physical_stock = Column(Float, nullable=False, default=0.0)
    difference = Column(Float, nullable=False, default=0.0)
    notes = Column(Text, nullable=True)

    audit = relationship("StockAudit", back_populates="items")
    item = relationship("InventoryItem")


class InventorySettings(Base):
    __tablename__ = "inventory_settings"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), unique=True, nullable=False, default=1)
    auto_deduction_enabled = Column(Boolean, default=True, nullable=False)
    deduction_stage = Column(String(30), default="PREPARING", nullable=False)  # CONFIRMED, PREPARING, READY_FOR_PICKUP, DELIVERED
    allow_negative_stock = Column(Boolean, default=False, nullable=False)
    stock_reservation_enabled = Column(Boolean, default=False, nullable=False)
    low_stock_alerts_enabled = Column(Boolean, default=True, nullable=False)
    purchase_approval_required = Column(Boolean, default=False, nullable=False)
    adjustment_approval_required = Column(Boolean, default=False, nullable=False)
    wastage_approval_required = Column(Boolean, default=False, nullable=False)
    expiry_tracking_enabled = Column(Boolean, default=True, nullable=False)
    default_costing_method = Column(String(20), default="AVERAGE", nullable=False)  # AVERAGE, FIFO, LATEST
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
