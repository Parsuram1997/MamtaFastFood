from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.auth import utcnow


class IncomeCategory(Base):
    __tablename__ = "income_categories"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(100), nullable=False, index=True)
    source_code = Column(String(40), nullable=True)  # DINE_IN, TAKEAWAY, WHATSAPP, ONLINE_DELIVERY, CATERING, OTHER_SALES, OTHER_INCOME
    description = Column(Text, nullable=True)
    is_system = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class FinancialAccount(Base):
    __tablename__ = "financial_accounts"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    name = Column(String(120), nullable=False)
    account_type = Column(String(30), nullable=False, default="CASH")  # CASH, BANK, UPI, OTHER
    bank_name = Column(String(120), nullable=True)
    account_number = Column(String(60), nullable=True)
    upi_id = Column(String(120), nullable=True)
    opening_balance_paise = Column(Integer, default=0, nullable=False)
    current_balance_paise = Column(Integer, default=0, nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class IncomeEntry(Base):
    __tablename__ = "income_entries"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    title = Column(String(180), nullable=False)
    category_id = Column(Integer, ForeignKey("income_categories.id", ondelete="SET NULL"), nullable=True, index=True)
    source = Column(String(40), nullable=False, default="OTHER_INCOME", index=True)
    amount_paise = Column(Integer, nullable=False, default=0)
    income_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    payment_method = Column(String(30), nullable=False, default="CASH")
    account_id = Column(Integer, ForeignKey("financial_accounts.id", ondelete="SET NULL"), nullable=True, index=True)
    received_from = Column(String(150), nullable=True)
    reference_number = Column(String(100), nullable=True)
    description = Column(Text, nullable=True)
    attachment_url = Column(String(500), nullable=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, unique=True, index=True)
    is_auto_synced = Column(Boolean, default=False, nullable=False)
    status = Column(String(20), default="APPROVED", nullable=False)  # PENDING, APPROVED, REJECTED
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    category = relationship("IncomeCategory")
    account = relationship("FinancialAccount")
    created_by = relationship("User", foreign_keys=[created_by_id])


class ExpenseCategory(Base):
    __tablename__ = "expense_categories"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    group_name = Column(String(60), nullable=False, index=True)  # SHOP, STAFF, KITCHEN, MARKETING, DELIVERY, ADMINISTRATIVE, FINANCIAL, OTHER
    name = Column(String(120), nullable=False, index=True)
    description = Column(Text, nullable=True)
    is_system = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ExpenseEntry(Base):
    __tablename__ = "expense_entries"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    title = Column(String(180), nullable=False)
    category_id = Column(Integer, ForeignKey("expense_categories.id", ondelete="SET NULL"), nullable=True, index=True)
    amount_paise = Column(Integer, nullable=False, default=0)
    paid_amount_paise = Column(Integer, nullable=False, default=0)
    balance_paise = Column(Integer, nullable=False, default=0)
    expense_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    due_date = Column(DateTime(timezone=True), nullable=True, index=True)
    payment_method = Column(String(30), nullable=False, default="CASH")
    vendor_name = Column(String(150), nullable=True)
    account_id = Column(Integer, ForeignKey("financial_accounts.id", ondelete="SET NULL"), nullable=True, index=True)
    reference_number = Column(String(100), nullable=True)
    gst_paise = Column(Integer, nullable=False, default=0)
    taxable_paise = Column(Integer, nullable=False, default=0)
    description = Column(Text, nullable=True)
    attachment_url = Column(String(500), nullable=True)
    payment_status = Column(String(20), nullable=False, default="PAID", index=True)  # PAID, UNPAID, PARTIAL, OVERDUE
    approval_status = Column(String(20), nullable=False, default="APPROVED")  # PENDING, APPROVED, REJECTED
    recurring_expense_id = Column(Integer, ForeignKey("recurring_expenses.id", ondelete="SET NULL"), nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    category = relationship("ExpenseCategory")
    account = relationship("FinancialAccount")
    payments = relationship("ExpensePayment", back_populates="expense", cascade="all, delete-orphan")
    created_by = relationship("User", foreign_keys=[created_by_id])


class ExpensePayment(Base):
    __tablename__ = "expense_payments"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    expense_id = Column(Integer, ForeignKey("expense_entries.id", ondelete="CASCADE"), nullable=False, index=True)
    amount_paise = Column(Integer, nullable=False)
    payment_method = Column(String(30), nullable=False, default="CASH")
    account_id = Column(Integer, ForeignKey("financial_accounts.id", ondelete="SET NULL"), nullable=True)
    payment_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    reference_number = Column(String(100), nullable=True)
    notes = Column(Text, nullable=True)
    recorded_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    expense = relationship("ExpenseEntry", back_populates="payments")
    account = relationship("FinancialAccount")


class RecurringExpense(Base):
    __tablename__ = "recurring_expenses"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    title = Column(String(180), nullable=False)
    category_id = Column(Integer, ForeignKey("expense_categories.id", ondelete="SET NULL"), nullable=True)
    amount_paise = Column(Integer, nullable=False, default=0)
    frequency = Column(String(20), nullable=False, default="MONTHLY")  # DAILY, WEEKLY, MONTHLY, QUARTERLY, YEARLY, CUSTOM
    custom_interval_days = Column(Integer, nullable=True)
    start_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    end_date = Column(DateTime(timezone=True), nullable=True)
    next_due_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    vendor_name = Column(String(150), nullable=True)
    payment_method = Column(String(30), nullable=False, default="CASH")
    reminder_days_before = Column(Integer, default=3, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    last_generated_at = Column(DateTime(timezone=True), nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    category = relationship("ExpenseCategory")


class AccountTransaction(Base):
    __tablename__ = "account_transactions"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    account_id = Column(Integer, ForeignKey("financial_accounts.id", ondelete="CASCADE"), nullable=False, index=True)
    transaction_type = Column(String(40), nullable=False, index=True)
    # INCOME, EXPENSE, CUSTOMER_REFUND, SUPPLIER_PAYMENT, ACCOUNT_TRANSFER, PURCHASE_PAYMENT, OTHER_ADJUSTMENT
    direction = Column(String(10), nullable=False, default="CREDIT")  # CREDIT (+), DEBIT (-)
    amount_paise = Column(Integer, nullable=False, default=0)
    balance_before_paise = Column(Integer, nullable=False, default=0)
    balance_after_paise = Column(Integer, nullable=False, default=0)
    payment_method = Column(String(30), nullable=True)
    category_name = Column(String(120), nullable=True)
    description = Column(Text, nullable=True)
    reference_type = Column(String(40), nullable=True)
    reference_id = Column(String(80), nullable=True)
    transaction_date = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    account = relationship("FinancialAccount")
    created_by = relationship("User")


class FinancialTransfer(Base):
    __tablename__ = "financial_transfers"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    from_account_id = Column(Integer, ForeignKey("financial_accounts.id", ondelete="RESTRICT"), nullable=False)
    to_account_id = Column(Integer, ForeignKey("financial_accounts.id", ondelete="RESTRICT"), nullable=False)
    transfer_type = Column(String(30), default="TRANSFER", nullable=False)  # TRANSFER, CASH_DEPOSIT, CASH_WITHDRAWAL
    amount_paise = Column(Integer, nullable=False)
    transfer_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    reference_number = Column(String(100), nullable=True)
    notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    from_account = relationship("FinancialAccount", foreign_keys=[from_account_id])
    to_account = relationship("FinancialAccount", foreign_keys=[to_account_id])


class FinanceSettings(Base):
    __tablename__ = "finance_settings"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), unique=True, nullable=False, default=1)
    default_currency = Column(String(10), default="INR", nullable=False)
    financial_year_start_month = Column(Integer, default=4, nullable=False)  # April
    expense_approval_required = Column(Boolean, default=False, nullable=False)
    income_approval_required = Column(Boolean, default=False, nullable=False)
    accounting_recognition_method = Column(String(20), default="CASH", nullable=False)  # CASH (only PAID orders), ACCRUAL (all non-cancelled orders)
    recurring_reminders_enabled = Column(Boolean, default=True, nullable=False)
    default_cash_account_id = Column(Integer, nullable=True)
    default_bank_account_id = Column(Integer, nullable=True)
    default_upi_account_id = Column(Integer, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class FinanceAuditLog(Base):
    __tablename__ = "finance_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, default=1, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(80), nullable=False, index=True)
    entity_type = Column(String(50), nullable=False)
    entity_id = Column(String(60), nullable=True)
    amount_paise = Column(Integer, nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    user = relationship("User")
