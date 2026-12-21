from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.auth import utcnow


class DiningTable(Base):
    __tablename__ = "dining_tables"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    table_number = Column(String(30), nullable=False, index=True)
    capacity = Column(Integer, nullable=False, default=4)
    section = Column(String(80), nullable=False, default="Main Hall")
    status = Column(String(30), nullable=False, default="AVAILABLE", index=True)  # AVAILABLE, OCCUPIED, BILL_PENDING, RESERVED, CLEANING
    assigned_waiter_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    allow_seat_sharing = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    waiter = relationship("User")
    sessions = relationship("TableSession", back_populates="table", cascade="all, delete-orphan")


class TableSession(Base):
    __tablename__ = "table_sessions"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    table_id = Column(Integer, ForeignKey("dining_tables.id", ondelete="CASCADE"), nullable=False, index=True)
    guests_count = Column(Integer, nullable=False, default=1)
    waiter_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(30), nullable=False, default="ACTIVE", index=True)  # ACTIVE, BILL_PENDING, COMPLETED
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    ended_at = Column(DateTime(timezone=True), nullable=True)

    table = relationship("DiningTable", back_populates="sessions")
    waiter = relationship("User")
    kots = relationship("TableKOT", back_populates="session", cascade="all, delete-orphan")


class TableKOT(Base):
    __tablename__ = "table_kots"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    session_id = Column(Integer, ForeignKey("table_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    kot_number = Column(String(40), unique=True, nullable=False, index=True)
    status = Column(String(30), nullable=False, default="PREPARING")  # NEW, PREPARING, READY, SERVED
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    session = relationship("TableSession", back_populates="kots")
    order = relationship("Order")


class TableReservation(Base):
    __tablename__ = "table_reservations"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    table_id = Column(Integer, ForeignKey("dining_tables.id", ondelete="CASCADE"), nullable=False, index=True)
    customer_name = Column(String(120), nullable=False)
    customer_phone = Column(String(20), nullable=False)
    guests_count = Column(Integer, nullable=False, default=2)
    reserved_for = Column(String(40), nullable=False)
    notes = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="CONFIRMED")  # CONFIRMED, SEATED, CANCELLED
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    table = relationship("DiningTable")
