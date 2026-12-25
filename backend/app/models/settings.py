from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint

from app.core.database import Base
from app.models.auth import utcnow


class RestaurantSettings(Base):
    __tablename__ = "restaurant_settings"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    # Section 1: Restaurant Info
    restaurant_name = Column(String(150), nullable=False, default="Mamta Fast Food Center")
    owner_name = Column(String(150), nullable=True, default="")
    tagline = Column(String(150), nullable=False, default="Har Bite Mein Swad!")
    logo_url = Column(String(500), nullable=True)
    phone_number = Column(String(20), nullable=True)
    whatsapp_number = Column(String(20), nullable=True)
    business_email = Column(String(150), nullable=True)
    address = Column(Text, nullable=True)
    city = Column(String(80), nullable=True)
    state = Column(String(80), nullable=True)
    pin_code = Column(String(20), nullable=True)
    google_maps_url = Column(String(500), nullable=True)
    description = Column(Text, nullable=True)

    # Section 2: Status & Holidays
    is_open = Column(Boolean, default=True, nullable=False)
    weekly_closing_day = Column(String(20), nullable=True)
    temporary_closed = Column(Boolean, default=False, nullable=False)
    vacation_mode = Column(Boolean, default=False, nullable=False)
    holiday_message = Column(Text, nullable=True)

    # Section 3: Delivery
    delivery_enabled = Column(Boolean, default=True, nullable=False)
    pickup_enabled = Column(Boolean, default=True, nullable=False)
    default_delivery_charge_paise = Column(Integer, default=2000, nullable=False)
    min_order_amount_paise = Column(Integer, default=5000, nullable=False)
    free_delivery_above_paise = Column(Integer, default=0, nullable=False)
    estimated_delivery_minutes = Column(Integer, default=30, nullable=False)
    max_delivery_distance_km = Column(Integer, default=10, nullable=False)
    delivery_instructions = Column(Text, nullable=True)

    # Section 4: Order Settings
    order_acceptance_mode = Column(String(20), default="MANUAL", nullable=False)
    max_pending_orders = Column(Integer, default=50, nullable=False)
    estimated_prep_minutes = Column(Integer, default=20, nullable=False)
    allow_preorders = Column(Boolean, default=False, nullable=False)
    allow_orders_when_closed = Column(Boolean, default=False, nullable=False)
    cancellation_policy = Column(Text, nullable=True)

    # Section 5: Payment Settings
    cod_enabled = Column(Boolean, default=True, nullable=False)
    cop_enabled = Column(Boolean, default=True, nullable=False)
    upi_enabled = Column(Boolean, default=True, nullable=False)
    upi_id = Column(String(120), nullable=True)
    upi_qr_url = Column(String(500), nullable=True)
    payment_instructions = Column(Text, nullable=True)
    payment_verification_mode = Column(String(30), default="MANUAL", nullable=False)

    # Section 6: Notification Preferences (JSON)
    notify_preferences_json = Column(Text, nullable=True)

    # Section 8: General Preferences
    currency = Column(String(10), default="INR", nullable=False)
    currency_symbol = Column(String(10), default="₹", nullable=False)
    timezone = Column(String(50), default="Asia/Kolkata", nullable=False)
    date_format = Column(String(20), default="DD/MM/YYYY", nullable=False)
    time_format = Column(String(10), default="12h", nullable=False)
    default_language = Column(String(20), default="en", nullable=False)
    tax_enabled = Column(Boolean, default=False, nullable=False)
    tax_rate_percent = Column(Integer, default=0, nullable=False)
    tax_inclusive = Column(Boolean, default=False, nullable=False)
    gst_number = Column(String(30), nullable=True)
    invoice_prefix = Column(String(20), default="INV", nullable=False)
    order_id_prefix = Column(String(20), default="MFF", nullable=False)

    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class BusinessHour(Base):
    __tablename__ = "business_hours"
    __table_args__ = (UniqueConstraint("restaurant_id", "day_of_week", name="uq_business_hours_rest_day"),)

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    day_of_week = Column(String(20), nullable=False)  # Monday..Sunday
    open_time = Column(String(10), nullable=False, default="10:00")
    close_time = Column(String(10), nullable=False, default="22:30")
    is_closed = Column(Boolean, default=False, nullable=False)


class WhatsAppIntegration(Base):
    __tablename__ = "whatsapp_integrations"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    provider = Column(String(50), nullable=False, default="AISENSY")
    api_key_encrypted = Column(Text, nullable=True)
    webhook_secret_encrypted = Column(Text, nullable=True)
    business_whatsapp_number = Column(String(20), nullable=True)
    status = Column(String(30), nullable=False, default="NOT_CONNECTED")  # NOT_CONNECTED, CONNECTED, ERROR, TEST_SUCCESSFUL
    last_checked_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    order_id = Column(Integer, nullable=True, index=True)
    recipient_number = Column(String(20), nullable=False, index=True)
    template_name = Column(String(100), nullable=False)
    payload_json = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="PENDING")  # PENDING, SENT, FAILED
    provider_message_id = Column(String(120), nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
