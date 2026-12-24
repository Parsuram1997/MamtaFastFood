from calendar import monthrange
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session, joinedload

from app.models.finance import (
    AccountTransaction,
    ExpenseCategory,
    ExpenseEntry,
    FinanceAuditLog,
    FinanceSettings,
    FinancialAccount,
    IncomeCategory,
    IncomeEntry,
    RecurringExpense,
)
from app.models.inventory import StockMovement
from app.models.orders import Order, Refund


def utcnow():
    return datetime.now(timezone.utc)


def get_or_create_finance_settings(db: Session, restaurant_id: int = 1) -> FinanceSettings:
    row = db.query(FinanceSettings).filter(FinanceSettings.restaurant_id == restaurant_id).first()
    if not row:
        cash_acc = db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == restaurant_id, FinancialAccount.account_type == "CASH").first()
        bank_acc = db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == restaurant_id, FinancialAccount.account_type == "BANK").first()
        upi_acc = db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == restaurant_id, FinancialAccount.account_type == "UPI").first()
        row = FinanceSettings(
            restaurant_id=restaurant_id,
            default_cash_account_id=cash_acc.id if cash_acc else None,
            default_bank_account_id=bank_acc.id if bank_acc else None,
            default_upi_account_id=upi_acc.id if upi_acc else None,
        )
        db.add(row)
        db.flush()
    return row


def resolve_account_for_method(db: Session, restaurant_id: int, payment_method: str | None) -> FinancialAccount | None:
    method = (payment_method or "CASH").upper()
    settings = get_or_create_finance_settings(db, restaurant_id)
    target_id = None
    if method == "UPI":
        target_id = settings.default_upi_account_id
    elif method in ("BANK", "CARD", "NEFT", "IMPS"):
        target_id = settings.default_bank_account_id
    else:
        target_id = settings.default_cash_account_id

    if target_id:
        acc = db.query(FinancialAccount).filter(FinancialAccount.id == target_id, FinancialAccount.is_active.is_(True)).first()
        if acc:
            return acc
    acc_type = "UPI" if method == "UPI" else ("BANK" if method in ("BANK", "CARD", "NEFT", "IMPS") else "CASH")
    acc = db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == restaurant_id, FinancialAccount.account_type == acc_type, FinancialAccount.is_active.is_(True)).first()
    if acc:
        return acc
    return db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == restaurant_id, FinancialAccount.is_active.is_(True)).first()


def record_account_transaction(
    db: Session,
    restaurant_id: int,
    account: FinancialAccount | None,
    tx_type: str,
    direction: str,
    amount_paise: int,
    payment_method: str | None = None,
    category_name: str | None = None,
    description: str | None = None,
    ref_type: str | None = None,
    ref_id: str | None = None,
    tx_date: datetime | None = None,
    user_id: int | None = None,
) -> AccountTransaction | None:
    if not account or amount_paise <= 0:
        return None
    bal_before = int(account.current_balance_paise or 0)
    delta = int(amount_paise) if direction == "CREDIT" else -int(amount_paise)
    bal_after = bal_before + delta
    account.current_balance_paise = bal_after

    tx = AccountTransaction(
        restaurant_id=restaurant_id,
        account_id=account.id,
        transaction_type=tx_type,
        direction=direction,
        amount_paise=int(amount_paise),
        balance_before_paise=bal_before,
        balance_after_paise=bal_after,
        payment_method=payment_method,
        category_name=category_name,
        description=description,
        reference_type=ref_type,
        reference_id=str(ref_id) if ref_id is not None else None,
        transaction_date=tx_date or utcnow(),
        created_by_id=user_id,
    )
    db.add(tx)
    db.flush()
    return tx


def log_finance_audit(
    db: Session,
    restaurant_id: int,
    user_id: int | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    amount_paise: int | None = None,
    details: str | None = None,
) -> None:
    db.add(
        FinanceAuditLog(
            restaurant_id=restaurant_id,
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            amount_paise=amount_paise,
            details=details,
        )
    )


def sync_realized_sales_to_income(db: Session, restaurant_id: int = 1) -> int:
    """Idempotently import realized restaurant sales from Orders into IncomeEntry without double counting."""
    settings = get_or_create_finance_settings(db, restaurant_id)
    existing_order_ids = {
        row[0]
        for row in db.query(IncomeEntry.order_id)
        .filter(IncomeEntry.restaurant_id == restaurant_id, IncomeEntry.order_id.isnot(None))
        .all()
    }
    cats = {
        c.source_code: c
        for c in db.query(IncomeCategory).filter(IncomeCategory.restaurant_id == restaurant_id).all()
        if c.source_code
    }

    q = (
        db.query(Order)
        .options(joinedload(Order.customer))
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.status.notin_(["CANCELLED", "REJECTED"]),
        )
    )
    if settings.accounting_recognition_method == "CASH":
        q = q.filter(Order.payment_status == "PAID")

    imported = 0
    for ord_obj in q.all():
        if ord_obj.id in existing_order_ids:
            continue
        if ord_obj.source == "DINE_IN":
            src_code = "DINE_IN"
        elif ord_obj.fulfillment_type == "PICKUP":
            src_code = "TAKEAWAY"
        elif ord_obj.source == "WHATSAPP":
            src_code = "WHATSAPP"
        else:
            src_code = "ONLINE_DELIVERY"

        cat = cats.get(src_code) or cats.get("OTHER_SALES")
        is_paid = ord_obj.payment_status == "PAID"
        acc = resolve_account_for_method(db, restaurant_id, ord_obj.payment_method) if is_paid else None

        inc = IncomeEntry(
            restaurant_id=restaurant_id,
            title=f"Order #{ord_obj.order_number}",
            category_id=cat.id if cat else None,
            source=src_code,
            amount_paise=int(ord_obj.grand_total_paise or 0),
            income_date=ord_obj.created_at or utcnow(),
            payment_method=ord_obj.payment_method or "CASH",
            account_id=acc.id if acc else None,
            received_from=ord_obj.customer.name if ord_obj.customer else "Customer",
            reference_number=ord_obj.order_number,
            description=f"Auto-synced {src_code.replace('_', ' ')} sale",
            order_id=ord_obj.id,
            is_auto_synced=True,
            status="APPROVED",
        )
        db.add(inc)
        db.flush()

        # Only credit cash/bank account if money is actually collected (PAID)
        if is_paid and acc and inc.amount_paise > 0:
            record_account_transaction(
                db,
                restaurant_id,
                acc,
                tx_type="INCOME",
                direction="CREDIT",
                amount_paise=inc.amount_paise,
                payment_method=ord_obj.payment_method,
                category_name=cat.name if cat else src_code,
                description=f"Sale collected: Order #{ord_obj.order_number}",
                ref_type="ORDER",
                ref_id=str(ord_obj.id),
                tx_date=ord_obj.created_at or utcnow(),
            )
        imported += 1

    if imported > 0:
        db.commit()
    return imported


def _advance_due_date(dt: datetime, frequency: str, custom_days: int | None = None) -> datetime:
    if frequency == "DAILY":
        return dt + timedelta(days=1)
    if frequency == "WEEKLY":
        return dt + timedelta(days=7)
    if frequency == "CUSTOM" and custom_days and custom_days > 0:
        return dt + timedelta(days=custom_days)
    months = 3 if frequency == "QUARTERLY" else (12 if frequency == "YEARLY" else 1)
    y = dt.year + (dt.month - 1 + months) // 12
    m = (dt.month - 1 + months) % 12 + 1
    d = min(dt.day, monthrange(y, m)[1])
    return dt.replace(year=y, month=m, day=d)


def generate_due_recurring_expenses(db: Session, restaurant_id: int = 1, user_id: int | None = None) -> int:
    now = utcnow()
    rows = (
        db.query(RecurringExpense)
        .filter(
            RecurringExpense.restaurant_id == restaurant_id,
            RecurringExpense.is_active.is_(True),
            RecurringExpense.next_due_date <= now,
        )
        .all()
    )
    generated = 0
    for rec in rows:
        while rec.next_due_date <= now:
            if rec.end_date and rec.next_due_date > rec.end_date:
                rec.is_active = False
                break
            due_dt = rec.next_due_date
            exp = ExpenseEntry(
                restaurant_id=restaurant_id,
                title=f"{rec.title} (Recurring)",
                category_id=rec.category_id,
                amount_paise=rec.amount_paise,
                paid_amount_paise=0,
                balance_paise=rec.amount_paise,
                expense_date=due_dt,
                due_date=due_dt,
                payment_method=rec.payment_method,
                vendor_name=rec.vendor_name,
                payment_status="UNPAID",
                approval_status="APPROVED",
                recurring_expense_id=rec.id,
                created_by_id=user_id,
            )
            db.add(exp)
            db.flush()
            log_finance_audit(
                db,
                restaurant_id,
                user_id,
                "RECURRING_EXPENSE_GENERATED",
                "expense_entry",
                str(exp.id),
                rec.amount_paise,
                f"Auto-generated unpaid expense from recurring rule '{rec.title}'",
            )
            rec.last_generated_at = now
            rec.next_due_date = _advance_due_date(rec.next_due_date, rec.frequency, rec.custom_interval_days)
            generated += 1

    if generated > 0:
        db.commit()
    return generated


def compute_profit_and_loss(db: Session, restaurant_id: int, start_dt: datetime, end_dt: datetime) -> dict:
    # 1. Sales & Other Income (never double count order sales)
    orders = (
        db.query(Order)
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.status.notin_(["CANCELLED", "REJECTED"]),
            Order.created_at >= start_dt,
            Order.created_at <= end_dt,
        )
        .all()
    )
    order_sales_paise = sum(int(o.grand_total_paise or 0) for o in orders)
    collected_sales_paise = sum(int(o.grand_total_paise or 0) for o in orders if o.payment_status == "PAID")

    manual_incomes = (
        db.query(IncomeEntry)
        .filter(
            IncomeEntry.restaurant_id == restaurant_id,
            IncomeEntry.is_auto_synced.is_(False),
            IncomeEntry.status == "APPROVED",
            IncomeEntry.income_date >= start_dt,
            IncomeEntry.income_date <= end_dt,
        )
        .all()
    )
    other_income_paise = sum(int(i.amount_paise or 0) for i in manual_incomes)
    gross_sales_paise = order_sales_paise + other_income_paise

    # 2. Refunds
    refunds = (
        db.query(Refund)
        .join(Order, Refund.order_id == Order.id)
        .filter(
            Order.restaurant_id == restaurant_id,
            Refund.status == "REFUNDED",
            Refund.created_at >= start_dt,
            Refund.created_at <= end_dt,
        )
        .all()
    )
    refunds_paise = sum(int(r.refund_amount_paise or 0) for r in refunds)
    net_sales_paise = max(0, gross_sales_paise - refunds_paise)

    # 3. COGS from actual inventory ingredient consumption (NOT raw purchases!)
    consumptions = (
        db.query(StockMovement)
        .filter(
            StockMovement.restaurant_id == restaurant_id,
            StockMovement.transaction_type == "ORDER_CONSUMPTION",
            StockMovement.created_at >= start_dt,
            StockMovement.created_at <= end_dt,
        )
        .all()
    )
    cogs_paise = sum(int(m.cost_paise or 0) for m in consumptions)
    gross_profit_paise = net_sales_paise - cogs_paise

    # 4. Operating vs Financial Expenses
    expenses = (
        db.query(ExpenseEntry)
        .options(joinedload(ExpenseEntry.category))
        .filter(
            ExpenseEntry.restaurant_id == restaurant_id,
            ExpenseEntry.approval_status == "APPROVED",
            ExpenseEntry.expense_date >= start_dt,
            ExpenseEntry.expense_date <= end_dt,
        )
        .all()
    )
    operating_expenses_paise = 0
    financial_expenses_paise = 0
    gst_paid_paise = 0
    for e in expenses:
        gst_paid_paise += int(e.gst_paise or 0)
        grp = e.category.group_name if e.category else "OTHER"
        if grp == "FINANCIAL":
            financial_expenses_paise += int(e.amount_paise or 0)
        else:
            operating_expenses_paise += int(e.amount_paise or 0)

    operating_profit_paise = gross_profit_paise - operating_expenses_paise
    net_profit_paise = operating_profit_paise - financial_expenses_paise
    profit_margin_percent = round((net_profit_paise / net_sales_paise) * 100, 1) if net_sales_paise > 0 else 0.0

    return {
        "gross_sales_paise": gross_sales_paise,
        "order_sales_paise": order_sales_paise,
        "other_income_paise": other_income_paise,
        "collected_sales_paise": collected_sales_paise,
        "discounts_paise": 0,
        "refunds_paise": refunds_paise,
        "net_sales_paise": net_sales_paise,
        "cogs_paise": cogs_paise,
        "gross_profit_paise": gross_profit_paise,
        "operating_expenses_paise": operating_expenses_paise,
        "operating_profit_paise": operating_profit_paise,
        "financial_expenses_paise": financial_expenses_paise,
        "net_profit_paise": net_profit_paise,
        "profit_margin_percent": profit_margin_percent,
        "gst_paid_paise": gst_paid_paise,
    }
