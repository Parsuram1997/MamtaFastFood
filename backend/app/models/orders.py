from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.auth import utcnow


class Customer(Base):
    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("restaurant_id", "whatsapp_number", name="uq_customers_rest_phone"),)

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(150), nullable=False)
    whatsapp_number = Column(String(20), nullable=False, index=True)
    total_orders = Column(Integer, default=0, nullable=False)
    total_spent_paise = Column(Integer, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    last_order_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    addresses = relationship("CustomerAddress", back_populates="customer", cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="customer")


class CustomerAddress(Base):
    __tablename__ = "customer_addresses"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    address_line = Column(Text, nullable=False)
    landmark = Column(String(255), nullable=True)
    area = Column(String(120), nullable=True)
    is_default = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    customer = relationship("Customer", back_populates="addresses")


class DeliveryZone(Base):
    __tablename__ = "delivery_zones"
    __table_args__ = (UniqueConstraint("restaurant_id", "name", name="uq_delivery_zones_rest_name"),)

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(120), nullable=False, index=True)
    delivery_charge_paise = Column(Integer, default=0, nullable=False)
    min_order_paise = Column(Integer, default=0, nullable=False)
    estimated_minutes = Column(Integer, default=30, nullable=False)
    max_distance_km = Column(Integer, nullable=True)
    delivery_until_time = Column(String(10), nullable=True)  # e.g. "20:00" (24h HH:MM)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class DeliveryStaff(Base):
    __tablename__ = "delivery_staff"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    mobile_number = Column(String(20), nullable=False)
    address = Column(Text, nullable=True)
    profile_photo_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    availability_status = Column(String(20), default="AVAILABLE", nullable=False)  # AVAILABLE, ON_DELIVERY, UNAVAILABLE
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User")
    assignments = relationship("DeliveryAssignment", back_populates="delivery_staff")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    order_number = Column(String(40), unique=True, nullable=False, index=True)
    idempotency_key = Column(String(80), unique=True, nullable=True, index=True)
    external_event_id = Column(String(120), unique=True, nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False, index=True)
    table_id = Column(Integer, ForeignKey("dining_tables.id", ondelete="SET NULL"), nullable=True, index=True)
    session_id = Column(Integer, ForeignKey("table_sessions.id", ondelete="SET NULL"), nullable=True, index=True)
    kot_id = Column(Integer, nullable=True)
    source = Column(String(30), default="WHATSAPP", nullable=False, index=True)
    fulfillment_type = Column(String(30), nullable=False, default="DELIVERY")  # DELIVERY, PICKUP
    delivery_address = Column(Text, nullable=True)
    delivery_landmark = Column(String(255), nullable=True)
    status = Column(String(30), default="NEW", nullable=False, index=True)
    subtotal_paise = Column(Integer, nullable=False, default=0)
    delivery_charge_paise = Column(Integer, nullable=False, default=0)
    grand_total_paise = Column(Integer, nullable=False, default=0)
    payment_method = Column(String(20), nullable=False, default="CASH")  # CASH, UPI
    payment_status = Column(String(20), nullable=False, default="PENDING", index=True)  # PENDING, PAID, FAILED, REFUNDED
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    customer = relationship("Customer", back_populates="orders")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    status_history = relationship("OrderStatusHistory", back_populates="order", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="order", cascade="all, delete-orphan")
    delivery_assignment = relationship("DeliveryAssignment", back_populates="order", uselist=False)


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="RESTRICT"), nullable=False, index=True)
    variant_id = Column(Integer, nullable=True)
    variant_name = Column(String(80), nullable=True)
    product_name = Column(String(150), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    unit_price_paise = Column(Integer, nullable=False)
    total_price_paise = Column(Integer, nullable=False)

    order = relationship("Order", back_populates="items")
    product = relationship("Product", back_populates="order_items")


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    previous_status = Column(String(30), nullable=True)
    new_status = Column(String(30), nullable=False)
    updated_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    order = relationship("Order", back_populates="status_history")


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    amount_paise = Column(Integer, nullable=False)
    paid_amount_paise = Column(Integer, default=0, nullable=False)
    method = Column(String(20), nullable=False)  # CASH, UPI
    status = Column(String(20), nullable=False, default="PENDING", index=True)
    verification_status = Column(String(30), nullable=False, default="PENDING_VERIFICATION")
    transaction_reference = Column(String(120), nullable=True, index=True)
    screenshot_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    received_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    paid_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="payments")
    received_by = relationship("User")
    transactions = relationship("PaymentTransaction", back_populates="payment", cascade="all, delete-orphan")
    verifications = relationship("PaymentVerification", back_populates="payment", cascade="all, delete-orphan")
    audit_logs = relationship("PaymentAuditLog", back_populates="payment", cascade="all, delete-orphan")


class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"

    id = Column(Integer, primary_key=True, index=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    amount_paise = Column(Integer, nullable=False)
    method = Column(String(20), nullable=False)
    transaction_reference = Column(String(120), nullable=True)
    status = Column(String(20), nullable=False)
    notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    payment = relationship("Payment", back_populates="transactions")


class Refund(Base):
    __tablename__ = "refunds"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    original_amount_paise = Column(Integer, nullable=False)
    refund_amount_paise = Column(Integer, nullable=False)
    reason = Column(Text, nullable=False)
    method = Column(String(20), nullable=False, default="UPI")
    refund_reference = Column(String(120), nullable=True)
    status = Column(String(20), nullable=False, default="REQUESTED", index=True)  # REQUESTED, APPROVED, PROCESSING, REFUNDED, REJECTED
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    refunded_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    payment = relationship("Payment")
    order = relationship("Order")


class PaymentVerification(Base):
    __tablename__ = "payment_verifications"

    id = Column(Integer, primary_key=True, index=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    verified_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    verification_mode = Column(String(30), nullable=False, default="MANUAL")
    transaction_reference = Column(String(120), nullable=True)
    status = Column(String(30), nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    payment = relationship("Payment", back_populates="verifications")


class PaymentAuditLog(Base):
    __tablename__ = "payment_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(80), nullable=False)
    previous_status = Column(String(30), nullable=True)
    new_status = Column(String(30), nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    payment = relationship("Payment", back_populates="audit_logs")


class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    expense_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    category = Column(String(80), nullable=False, index=True)
    description = Column(Text, nullable=False)
    amount_paise = Column(Integer, nullable=False)
    payment_method = Column(String(20), nullable=False, default="CASH")
    reference_number = Column(String(120), nullable=True)
    notes = Column(Text, nullable=True)
    added_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class DeliveryAssignment(Base):
    __tablename__ = "delivery_assignments"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    staff_id = Column(Integer, ForeignKey("staff.id", ondelete="SET NULL"), nullable=True, index=True)
    delivery_staff_id = Column(Integer, ForeignKey("delivery_staff.id", ondelete="SET NULL"), nullable=True, index=True)
    zone_id = Column(Integer, ForeignKey("delivery_zones.id", ondelete="SET NULL"), nullable=True, index=True)
    status = Column(String(30), nullable=False, default="PENDING_ASSIGNMENT")
    assigned_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    delivered_at = Column(DateTime(timezone=True), nullable=True)
    failure_reason = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="delivery_assignment")
    staff = relationship("Staff", back_populates="delivery_assignments")
    delivery_staff = relationship("DeliveryStaff", back_populates="assignments")
    zone = relationship("DeliveryZone")
    status_history = relationship(
        "DeliveryStatusHistory",
        back_populates="assignment",
        cascade="all, delete-orphan",
        order_by="DeliveryStatusHistory.created_at",
    )


class DeliveryStatusHistory(Base):
    __tablename__ = "delivery_status_history"

    id = Column(Integer, primary_key=True, index=True)
    assignment_id = Column(Integer, ForeignKey("delivery_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    previous_status = Column(String(30), nullable=True)
    new_status = Column(String(30), nullable=False)
    updated_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    notes = Column(Text, nullable=True)
    failure_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    assignment = relationship("DeliveryAssignment", back_populates="status_history")
