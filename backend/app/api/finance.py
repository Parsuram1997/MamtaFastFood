import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_permission
from app.core.config import settings as app_settings
from app.core.database import get_db
from app.models.auth import User
from app.models.finance import (
    AccountTransaction,
    ExpenseCategory,
    ExpenseEntry,
    ExpensePayment,
    FinanceAuditLog,
    FinancialAccount,
    FinancialTransfer,
    IncomeCategory,
    IncomeEntry,
    RecurringExpense,
)
from app.models.inventory import Purchase
from app.models.orders import Order
from app.services.finance_service import (
    compute_profit_and_loss,
    generate_due_recurring_expenses,
    get_or_create_finance_settings,
    log_finance_audit,
    record_account_transaction,
    resolve_account_for_method,
    sync_realized_sales_to_income,
)

router = APIRouter(prefix="/api/finance", tags=["finance"])

UPLOAD_DIR = Path(app_settings.UPLOAD_DIR) / "finance"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def utcnow():
    return datetime.now(timezone.utc)


def _parse_date(val: Optional[str], end_of_day: bool = False) -> Optional[datetime]:
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        if end_of_day and len(val) <= 10:
            dt = dt.replace(hour=23, minute=59, second=59, microsecond=999999)
        return dt
    except ValueError:
        return None


def _resolve_range(range_key: str, start_date: Optional[str], end_date: Optional[str]) -> tuple[datetime, datetime]:
    now = utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = now.replace(hour=23, minute=59, second=59, microsecond=999999)
    if range_key == "today":
        return today_start, today_end
    if range_key == "yesterday":
        y = today_start - timedelta(days=1)
        return y, y.replace(hour=23, minute=59, second=59, microsecond=999999)
    if range_key == "this_week":
        return today_start - timedelta(days=today_start.weekday()), today_end
    if range_key == "last_month":
        first_this = today_start.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        return last_prev.replace(day=1, hour=0, minute=0, second=0, microsecond=0), last_prev.replace(hour=23, minute=59, second=59, microsecond=999999)
    if range_key == "this_year":
        return today_start.replace(month=1, day=1), today_end
    if range_key == "custom" and start_date:
        sd = _parse_date(start_date) or today_start.replace(day=1)
        ed = _parse_date(end_date, end_of_day=True) or today_end
        return sd, ed
    return today_start.replace(day=1), today_end


# ---------------------------------------------------------------------------
# 1. DASHBOARD
# ---------------------------------------------------------------------------
@router.get("/dashboard")
def finance_dashboard(
    range_key: str = Query("this_month"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("finance", "view")),
):
    rid = current_user.restaurant_id or 1
    sync_realized_sales_to_income(db, rid)
    generate_due_recurring_expenses(db, rid, current_user.id)

    now = utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = now.replace(hour=23, minute=59, second=59, microsecond=999999)
    month_start = today_start.replace(day=1)

    today_pnl = compute_profit_and_loss(db, rid, today_start, today_end)
    month_pnl = compute_profit_and_loss(db, rid, month_start, today_end)
    sel_start, sel_end = _resolve_range(range_key, start_date, end_date)

    # Pending Expenses, Receivables, Payables, Cash Balance
    unpaid_expenses = (
        db.query(ExpenseEntry)
        .filter(ExpenseEntry.restaurant_id == rid, ExpenseEntry.payment_status.in_(["UNPAID", "PARTIAL", "OVERDUE"]))
        .all()
    )
    pending_expenses_paise = sum(int(e.balance_paise or 0) for e in unpaid_expenses)

    unpaid_orders = (
        db.query(Order)
        .filter(Order.restaurant_id == rid, Order.status.notin_(["CANCELLED", "REJECTED"]), Order.payment_status != "PAID")
        .all()
    )
    total_receivables_paise = sum(int(o.grand_total_paise or 0) for o in unpaid_orders)

    supplier_payables = (
        db.query(Purchase)
        .filter(Purchase.restaurant_id == rid, Purchase.status != "CANCELLED", Purchase.balance_paise > 0)
        .all()
    )
    total_payables_paise = pending_expenses_paise + sum(int(p.balance_paise or 0) for p in supplier_payables)

    accounts = db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == rid, FinancialAccount.is_active.is_(True)).all()
    available_cash_paise = sum(int(a.current_balance_paise or 0) for a in accounts)

    # Breakdowns for selected range
    incomes_sel = (
        db.query(IncomeEntry)
        .filter(IncomeEntry.restaurant_id == rid, IncomeEntry.status == "APPROVED", IncomeEntry.income_date >= sel_start, IncomeEntry.income_date <= sel_end)
        .all()
    )
    expenses_sel = (
        db.query(ExpenseEntry)
        .options(joinedload(ExpenseEntry.category))
        .filter(ExpenseEntry.restaurant_id == rid, ExpenseEntry.approval_status == "APPROVED", ExpenseEntry.expense_date >= sel_start, ExpenseEntry.expense_date <= sel_end)
        .all()
    )

    by_day_inc = defaultdict(int)
    by_day_exp = defaultdict(int)
    src_map = defaultdict(int)
    pm_map = defaultdict(int)
    for inc in incomes_sel:
        if inc.income_date:
            by_day_inc[inc.income_date.strftime("%d %b")] += int(inc.amount_paise or 0)
        src_map[inc.source or "OTHER"] += int(inc.amount_paise or 0)
        pm_map[inc.payment_method or "CASH"] += int(inc.amount_paise or 0)

    exp_cat_map = defaultdict(int)
    for exp in expenses_sel:
        if exp.expense_date:
            by_day_exp[exp.expense_date.strftime("%d %b")] += int(exp.amount_paise or 0)
        cat_name = exp.category.name if exp.category else "Other"
        exp_cat_map[cat_name] += int(exp.amount_paise or 0)

    all_days = []
    cur_d = sel_start
    while cur_d <= sel_end and len(all_days) < 31:
        k = cur_d.strftime("%d %b")
        if k not in all_days:
            all_days.append(k)
        cur_d += timedelta(days=1)

    inc_vs_exp = [
        {"date": d, "income_paise": by_day_inc[d], "expense_paise": by_day_exp[d], "profit_paise": by_day_inc[d] - by_day_exp[d]}
        for d in all_days
    ]

    recent_txs = (
        db.query(AccountTransaction)
        .options(joinedload(AccountTransaction.account))
        .filter(AccountTransaction.restaurant_id == rid)
        .order_by(AccountTransaction.id.desc())
        .limit(8)
        .all()
    )
    highest_expenses = sorted(expenses_sel, key=lambda x: x.amount_paise, reverse=True)[:6]
    upcoming_rec = (
        db.query(RecurringExpense)
        .options(joinedload(RecurringExpense.category))
        .filter(RecurringExpense.restaurant_id == rid, RecurringExpense.is_active.is_(True))
        .order_by(RecurringExpense.next_due_date.asc())
        .limit(6)
        .all()
    )

    return {
        "kpis": {
            "today_income_paise": today_pnl["net_sales_paise"],
            "today_expenses_paise": today_pnl["operating_expenses_paise"] + today_pnl["financial_expenses_paise"],
            "today_net_profit_paise": today_pnl["net_profit_paise"],
            "monthly_income_paise": month_pnl["net_sales_paise"],
            "monthly_expenses_paise": month_pnl["operating_expenses_paise"] + month_pnl["financial_expenses_paise"],
            "monthly_net_profit_paise": month_pnl["net_profit_paise"],
            "pending_expenses_paise": pending_expenses_paise,
            "total_receivables_paise": total_receivables_paise,
            "total_payables_paise": total_payables_paise,
            "available_cash_balance_paise": available_cash_paise,
        },
        "income_vs_expense_chart": inc_vs_exp,
        "expense_category_breakdown": sorted(
            [{"category": k, "amount_paise": v} for k, v in exp_cat_map.items()],
            key=lambda x: x["amount_paise"],
            reverse=True,
        )[:8],
        "income_source_breakdown": sorted(
            [{"source": k, "amount_paise": v} for k, v in src_map.items()],
            key=lambda x: x["amount_paise"],
            reverse=True,
        ),
        "payment_method_breakdown": sorted(
            [{"method": k, "amount_paise": v} for k, v in pm_map.items()],
            key=lambda x: x["amount_paise"],
            reverse=True,
        ),
        "recent_transactions": [
            {
                "id": t.id,
                "transaction_type": t.transaction_type,
                "direction": t.direction,
                "amount_paise": t.amount_paise,
                "account_name": t.account.name if t.account else "-",
                "description": t.description,
                "transaction_date": t.transaction_date.isoformat() if t.transaction_date else None,
            }
            for t in recent_txs
        ],
        "highest_expenses": [
            {
                "id": e.id,
                "title": e.title,
                "category_name": e.category.name if e.category else "Other",
                "amount_paise": e.amount_paise,
                "payment_status": e.payment_status,
                "expense_date": e.expense_date.isoformat() if e.expense_date else None,
            }
            for e in highest_expenses
        ],
        "upcoming_recurring": [
            {
                "id": r.id,
                "title": r.title,
                "category_name": r.category.name if r.category else "Other",
                "amount_paise": r.amount_paise,
                "frequency": r.frequency,
                "next_due_date": r.next_due_date.isoformat() if r.next_due_date else None,
            }
            for r in upcoming_rec
        ],
    }


# ---------------------------------------------------------------------------
# 2. INCOME MANAGEMENT
# ---------------------------------------------------------------------------
class IncomeIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    category_id: Optional[int] = None
    source: str = "OTHER_INCOME"
    amount_paise: int = Field(..., gt=0)
    income_date: Optional[str] = None
    payment_method: str = "CASH"
    account_id: Optional[int] = None
    received_from: Optional[str] = None
    reference_number: Optional[str] = None
    description: Optional[str] = None


@router.get("/income-categories")
def list_income_categories(db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "view"))):
    rid = current_user.restaurant_id or 1
    rows = db.query(IncomeCategory).filter(IncomeCategory.restaurant_id == rid, IncomeCategory.is_active.is_(True)).order_by(IncomeCategory.id.asc()).all()
    return [{"id": c.id, "name": c.name, "source_code": c.source_code} for c in rows]


@router.get("/incomes")
def list_incomes(
    search: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("finance", "view")),
):
    rid = current_user.restaurant_id or 1
    sync_realized_sales_to_income(db, rid)
    q = (
        db.query(IncomeEntry)
        .options(joinedload(IncomeEntry.category), joinedload(IncomeEntry.account))
        .filter(IncomeEntry.restaurant_id == rid)
    )
    if source and source != "ALL":
        q = q.filter(IncomeEntry.source == source)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((IncomeEntry.title.ilike(like)) | (IncomeEntry.received_from.ilike(like)) | (IncomeEntry.reference_number.ilike(like)))
    sd = _parse_date(start_date)
    ed = _parse_date(end_date, end_of_day=True)
    if sd:
        q = q.filter(IncomeEntry.income_date >= sd)
    if ed:
        q = q.filter(IncomeEntry.income_date <= ed)
    rows = q.order_by(IncomeEntry.income_date.desc(), IncomeEntry.id.desc()).limit(500).all()
    return [
        {
            "id": i.id,
            "title": i.title,
            "category_id": i.category_id,
            "category_name": i.category.name if i.category else i.source,
            "source": i.source,
            "amount_paise": i.amount_paise,
            "income_date": i.income_date.isoformat() if i.income_date else None,
            "payment_method": i.payment_method,
            "account_id": i.account_id,
            "account_name": i.account.name if i.account else "-",
            "received_from": i.received_from,
            "reference_number": i.reference_number,
            "description": i.description,
            "is_auto_synced": i.is_auto_synced,
            "status": i.status,
        }
        for i in rows
    ]


@router.post("/incomes")
def create_income(payload: IncomeIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "create"))):
    rid = current_user.restaurant_id or 1
    acc = (
        db.query(FinancialAccount).filter(FinancialAccount.id == payload.account_id, FinancialAccount.restaurant_id == rid).first()
        if payload.account_id
        else resolve_account_for_method(db, rid, payload.payment_method)
    )
    settings = get_or_create_finance_settings(db, rid)
    status_val = "PENDING" if (settings.income_approval_required and current_user.role.name != "OWNER") else "APPROVED"
    inc = IncomeEntry(
        restaurant_id=rid,
        title=payload.title.strip(),
        category_id=payload.category_id,
        source=payload.source,
        amount_paise=payload.amount_paise,
        income_date=_parse_date(payload.income_date) or utcnow(),
        payment_method=payload.payment_method,
        account_id=acc.id if acc else None,
        received_from=payload.received_from,
        reference_number=payload.reference_number,
        description=payload.description,
        is_auto_synced=False,
        status=status_val,
        created_by_id=current_user.id,
        approved_by_id=current_user.id if status_val == "APPROVED" else None,
    )
    db.add(inc)
    db.flush()
    if status_val == "APPROVED" and acc:
        record_account_transaction(
            db, rid, acc, "INCOME", "CREDIT", inc.amount_paise,
            inc.payment_method, inc.source, f"Manual Income: {inc.title}",
            "INCOME", str(inc.id), inc.income_date, current_user.id,
        )
    log_finance_audit(db, rid, current_user.id, "INCOME_CREATED", "income_entry", str(inc.id), inc.amount_paise, inc.title)
    db.commit()
    return {"id": inc.id, "status": inc.status}


@router.delete("/incomes/{inc_id}")
def delete_income(inc_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "delete"))):
    rid = current_user.restaurant_id or 1
    inc = db.query(IncomeEntry).filter(IncomeEntry.id == inc_id, IncomeEntry.restaurant_id == rid).first()
    if not inc:
        raise HTTPException(404, "Income entry not found")
    if inc.is_auto_synced:
        raise HTTPException(400, "Auto-synced order sales cannot be deleted directly")
    if inc.account_id and inc.status == "APPROVED":
        acc = db.query(FinancialAccount).filter(FinancialAccount.id == inc.account_id).first()
        record_account_transaction(
            db, rid, acc, "OTHER_ADJUSTMENT", "DEBIT", inc.amount_paise,
            inc.payment_method, inc.source, f"Reversed deleted income: {inc.title}",
            "INCOME_REVERSAL", str(inc.id), utcnow(), current_user.id,
        )
    log_finance_audit(db, rid, current_user.id, "INCOME_DELETED", "income_entry", str(inc.id), inc.amount_paise, inc.title)
    db.delete(inc)
    db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# 3. EXPENSE CATEGORIES & EXPENSES
# ---------------------------------------------------------------------------
class ExpCatIn(BaseModel):
    group_name: str = "OTHER"
    name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = None


@router.get("/expense-categories")
def list_expense_categories(include_inactive: bool = Query(False), db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "view"))):
    rid = current_user.restaurant_id or 1
    q = db.query(ExpenseCategory).filter(ExpenseCategory.restaurant_id == rid)
    if not include_inactive:
        q = q.filter(ExpenseCategory.is_active.is_(True))
    rows = q.order_by(ExpenseCategory.group_name.asc(), ExpenseCategory.name.asc()).all()
    return [{"id": c.id, "group_name": c.group_name, "name": c.name, "description": c.description, "is_system": c.is_system, "is_active": c.is_active} for c in rows]


@router.post("/expense-categories")
def create_expense_category(payload: ExpCatIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "create"))):
    rid = current_user.restaurant_id or 1
    c = ExpenseCategory(restaurant_id=rid, group_name=payload.group_name.upper(), name=payload.name.strip(), description=payload.description, is_system=False, is_active=True)
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "group_name": c.group_name, "name": c.name}


@router.patch("/expense-categories/{cat_id}/toggle")
def toggle_expense_category(cat_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "edit"))):
    rid = current_user.restaurant_id or 1
    c = db.query(ExpenseCategory).filter(ExpenseCategory.id == cat_id, ExpenseCategory.restaurant_id == rid).first()
    if not c:
        raise HTTPException(404, "Category not found")
    c.is_active = not c.is_active
    db.commit()
    return {"is_active": c.is_active}


class ExpenseIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    category_id: Optional[int] = None
    amount_paise: int = Field(..., gt=0)
    paid_amount_paise: Optional[int] = None
    expense_date: Optional[str] = None
    due_date: Optional[str] = None
    payment_method: str = "CASH"
    vendor_name: Optional[str] = None
    account_id: Optional[int] = None
    reference_number: Optional[str] = None
    gst_paise: int = 0
    taxable_paise: int = 0
    description: Optional[str] = None
    payment_status: str = "PAID"  # PAID, UNPAID, PARTIAL, OVERDUE


class ExpensePayIn(BaseModel):
    amount_paise: int = Field(..., gt=0)
    payment_method: str = "CASH"
    account_id: Optional[int] = None
    reference_number: Optional[str] = None
    notes: Optional[str] = None


@router.get("/expenses")
def list_expenses(
    search: Optional[str] = Query(None),
    category_id: Optional[int] = Query(None),
    payment_status: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("finance", "view")),
):
    rid = current_user.restaurant_id or 1
    generate_due_recurring_expenses(db, rid, current_user.id)
    q = (
        db.query(ExpenseEntry)
        .options(joinedload(ExpenseEntry.category), joinedload(ExpenseEntry.account), joinedload(ExpenseEntry.payments))
        .filter(ExpenseEntry.restaurant_id == rid)
    )
    if category_id:
        q = q.filter(ExpenseEntry.category_id == category_id)
    if payment_status and payment_status != "ALL":
        q = q.filter(ExpenseEntry.payment_status == payment_status)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((ExpenseEntry.title.ilike(like)) | (ExpenseEntry.vendor_name.ilike(like)) | (ExpenseEntry.reference_number.ilike(like)))
    sd = _parse_date(start_date)
    ed = _parse_date(end_date, end_of_day=True)
    if sd:
        q = q.filter(ExpenseEntry.expense_date >= sd)
    if ed:
        q = q.filter(ExpenseEntry.expense_date <= ed)
    rows = q.order_by(ExpenseEntry.expense_date.desc(), ExpenseEntry.id.desc()).limit(500).all()
    return [
        {
            "id": e.id,
            "title": e.title,
            "category_id": e.category_id,
            "category_name": e.category.name if e.category else "Other",
            "group_name": e.category.group_name if e.category else "OTHER",
            "amount_paise": e.amount_paise,
            "paid_amount_paise": e.paid_amount_paise,
            "balance_paise": e.balance_paise,
            "expense_date": e.expense_date.isoformat() if e.expense_date else None,
            "due_date": e.due_date.isoformat() if e.due_date else None,
            "payment_method": e.payment_method,
            "vendor_name": e.vendor_name,
            "account_id": e.account_id,
            "account_name": e.account.name if e.account else "-",
            "reference_number": e.reference_number,
            "gst_paise": e.gst_paise,
            "taxable_paise": e.taxable_paise,
            "description": e.description,
            "attachment_url": e.attachment_url,
            "payment_status": e.payment_status,
            "approval_status": e.approval_status,
            "payments": [
                {
                    "id": p.id,
                    "amount_paise": p.amount_paise,
                    "payment_method": p.payment_method,
                    "payment_date": p.payment_date.isoformat() if p.payment_date else None,
                    "reference_number": p.reference_number,
                    "notes": p.notes,
                }
                for p in e.payments
            ],
        }
        for e in rows
    ]


@router.post("/expenses")
def create_expense(payload: ExpenseIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "create"))):
    rid = current_user.restaurant_id or 1
    acc = (
        db.query(FinancialAccount).filter(FinancialAccount.id == payload.account_id, FinancialAccount.restaurant_id == rid).first()
        if payload.account_id
        else resolve_account_for_method(db, rid, payload.payment_method)
    )
    if payload.payment_status == "PAID":
        paid = payload.amount_paise
    elif payload.payment_status == "PARTIAL":
        paid = min(payload.amount_paise, max(0, payload.paid_amount_paise or 0))
    else:
        paid = 0
    bal = max(0, payload.amount_paise - paid)
    p_status = "PAID" if bal == 0 else ("PARTIAL" if paid > 0 else payload.payment_status)

    settings = get_or_create_finance_settings(db, rid)
    appr = "PENDING" if (settings.expense_approval_required and current_user.role.name != "OWNER") else "APPROVED"

    exp = ExpenseEntry(
        restaurant_id=rid,
        title=payload.title.strip(),
        category_id=payload.category_id,
        amount_paise=payload.amount_paise,
        paid_amount_paise=paid,
        balance_paise=bal,
        expense_date=_parse_date(payload.expense_date) or utcnow(),
        due_date=_parse_date(payload.due_date),
        payment_method=payload.payment_method,
        vendor_name=payload.vendor_name,
        account_id=acc.id if acc else None,
        reference_number=payload.reference_number,
        gst_paise=payload.gst_paise,
        taxable_paise=payload.taxable_paise,
        description=payload.description,
        payment_status=p_status,
        approval_status=appr,
        created_by_id=current_user.id,
        approved_by_id=current_user.id if appr == "APPROVED" else None,
    )
    db.add(exp)
    db.flush()

    if paid > 0:
        db.add(
            ExpensePayment(
                restaurant_id=rid,
                expense_id=exp.id,
                amount_paise=paid,
                payment_method=payload.payment_method,
                account_id=acc.id if acc else None,
                payment_date=exp.expense_date,
                reference_number=payload.reference_number,
                notes="Initial expense payment",
                recorded_by_id=current_user.id,
            )
        )
        if appr == "APPROVED" and acc:
            cat = db.query(ExpenseCategory).filter(ExpenseCategory.id == exp.category_id).first() if exp.category_id else None
            record_account_transaction(
                db, rid, acc, "EXPENSE", "DEBIT", paid,
                exp.payment_method, cat.name if cat else "Expense", f"Expense: {exp.title}",
                "EXPENSE", str(exp.id), exp.expense_date, current_user.id,
            )
    log_finance_audit(db, rid, current_user.id, "EXPENSE_CREATED", "expense_entry", str(exp.id), exp.amount_paise, exp.title)
    db.commit()
    return {"id": exp.id, "payment_status": exp.payment_status}


@router.post("/expenses/{exp_id}/payments")
def record_expense_payment(exp_id: int, payload: ExpensePayIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "edit"))):
    rid = current_user.restaurant_id or 1
    exp = db.query(ExpenseEntry).options(joinedload(ExpenseEntry.category)).filter(ExpenseEntry.id == exp_id, ExpenseEntry.restaurant_id == rid).first()
    if not exp:
        raise HTTPException(404, "Expense not found")
    if exp.balance_paise <= 0:
        raise HTTPException(400, "Expense is already fully paid")
    pay_amt = min(payload.amount_paise, exp.balance_paise)
    acc = (
        db.query(FinancialAccount).filter(FinancialAccount.id == payload.account_id, FinancialAccount.restaurant_id == rid).first()
        if payload.account_id
        else resolve_account_for_method(db, rid, payload.payment_method)
    )
    exp.paid_amount_paise += pay_amt
    exp.balance_paise = max(0, exp.amount_paise - exp.paid_amount_paise)
    exp.payment_status = "PAID" if exp.balance_paise == 0 else "PARTIAL"
    db.add(
        ExpensePayment(
            restaurant_id=rid,
            expense_id=exp.id,
            amount_paise=pay_amt,
            payment_method=payload.payment_method,
            account_id=acc.id if acc else None,
            reference_number=payload.reference_number,
            notes=payload.notes,
            recorded_by_id=current_user.id,
        )
    )
    if acc:
        record_account_transaction(
            db, rid, acc, "EXPENSE", "DEBIT", pay_amt,
            payload.payment_method, exp.category.name if exp.category else "Expense", f"Payment for Expense: {exp.title}",
            "EXPENSE", str(exp.id), utcnow(), current_user.id,
        )
    log_finance_audit(db, rid, current_user.id, "EXPENSE_PAYMENT_RECORDED", "expense_entry", str(exp.id), pay_amt, exp.title)
    db.commit()
    return {"paid_amount_paise": exp.paid_amount_paise, "balance_paise": exp.balance_paise, "payment_status": exp.payment_status}


@router.post("/expenses/{exp_id}/upload-receipt")
async def upload_expense_receipt(exp_id: int, file: UploadFile = File(...), db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "edit"))):
    rid = current_user.restaurant_id or 1
    exp = db.query(ExpenseEntry).filter(ExpenseEntry.id == exp_id, ExpenseEntry.restaurant_id == rid).first()
    if not exp:
        raise HTTPException(404, "Expense not found")
    ext = Path(file.filename or "receipt.png").suffix.lower() or ".png"
    fn = f"exp_{exp_id}_{uuid.uuid4().hex[:8]}{ext}"
    with open(UPLOAD_DIR / fn, "wb") as f:
        f.write(await file.read())
    exp.attachment_url = f"/uploads/finance/{fn}"
    db.commit()
    return {"attachment_url": exp.attachment_url}


@router.delete("/expenses/{exp_id}")
def delete_expense(exp_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "delete"))):
    rid = current_user.restaurant_id or 1
    exp = db.query(ExpenseEntry).filter(ExpenseEntry.id == exp_id, ExpenseEntry.restaurant_id == rid).first()
    if not exp:
        raise HTTPException(404, "Expense not found")
    if exp.paid_amount_paise > 0 and exp.account_id and exp.approval_status == "APPROVED":
        acc = db.query(FinancialAccount).filter(FinancialAccount.id == exp.account_id).first()
        record_account_transaction(
            db, rid, acc, "OTHER_ADJUSTMENT", "CREDIT", exp.paid_amount_paise,
            exp.payment_method, "Expense Reversal", f"Reversed deleted expense: {exp.title}",
            "EXPENSE_REVERSAL", str(exp.id), utcnow(), current_user.id,
        )
    log_finance_audit(db, rid, current_user.id, "EXPENSE_DELETED", "expense_entry", str(exp.id), exp.amount_paise, exp.title)
    db.delete(exp)
    db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# 4. RECURRING EXPENSES
# ---------------------------------------------------------------------------
class RecurringIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    category_id: Optional[int] = None
    amount_paise: int = Field(..., gt=0)
    frequency: str = "MONTHLY"
    custom_interval_days: Optional[int] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    next_due_date: Optional[str] = None
    vendor_name: Optional[str] = None
    payment_method: str = "CASH"
    reminder_days_before: int = 3


@router.get("/recurring-expenses")
def list_recurring(db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "view"))):
    rid = current_user.restaurant_id or 1
    rows = db.query(RecurringExpense).options(joinedload(RecurringExpense.category)).filter(RecurringExpense.restaurant_id == rid).order_by(RecurringExpense.next_due_date.asc()).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "category_id": r.category_id,
            "category_name": r.category.name if r.category else "Other",
            "amount_paise": r.amount_paise,
            "frequency": r.frequency,
            "custom_interval_days": r.custom_interval_days,
            "start_date": r.start_date.isoformat() if r.start_date else None,
            "end_date": r.end_date.isoformat() if r.end_date else None,
            "next_due_date": r.next_due_date.isoformat() if r.next_due_date else None,
            "vendor_name": r.vendor_name,
            "payment_method": r.payment_method,
            "reminder_days_before": r.reminder_days_before,
            "is_active": r.is_active,
        }
        for r in rows
    ]


@router.post("/recurring-expenses")
def create_recurring(payload: RecurringIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "create"))):
    rid = current_user.restaurant_id or 1
    sd = _parse_date(payload.start_date) or utcnow()
    nd = _parse_date(payload.next_due_date) or sd
    rec = RecurringExpense(
        restaurant_id=rid,
        title=payload.title.strip(),
        category_id=payload.category_id,
        amount_paise=payload.amount_paise,
        frequency=payload.frequency,
        custom_interval_days=payload.custom_interval_days,
        start_date=sd,
        end_date=_parse_date(payload.end_date),
        next_due_date=nd,
        vendor_name=payload.vendor_name,
        payment_method=payload.payment_method,
        reminder_days_before=payload.reminder_days_before,
        created_by_id=current_user.id,
    )
    db.add(rec)
    db.commit()
    return {"id": rec.id}


@router.post("/recurring-expenses/generate-due")
def trigger_recurring_generation(db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "edit"))):
    rid = current_user.restaurant_id or 1
    cnt = generate_due_recurring_expenses(db, rid, current_user.id)
    return {"generated": cnt}


@router.patch("/recurring-expenses/{rec_id}/toggle")
def toggle_recurring(rec_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "edit"))):
    rid = current_user.restaurant_id or 1
    rec = db.query(RecurringExpense).filter(RecurringExpense.id == rec_id, RecurringExpense.restaurant_id == rid).first()
    if not rec:
        raise HTTPException(404, "Recurring rule not found")
    rec.is_active = not rec.is_active
    db.commit()
    return {"is_active": rec.is_active}


# ---------------------------------------------------------------------------
# 5. CASH & BANK ACCOUNTS + TRANSFERS + TRANSACTIONS
# ---------------------------------------------------------------------------
class AccountIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    account_type: str = "CASH"
    bank_name: Optional[str] = None
    account_number: Optional[str] = None
    upi_id: Optional[str] = None
    opening_balance_paise: int = 0


class TransferIn(BaseModel):
    from_account_id: int
    to_account_id: int
    transfer_type: str = "TRANSFER"  # TRANSFER, CASH_DEPOSIT, CASH_WITHDRAWAL
    amount_paise: int = Field(..., gt=0)
    reference_number: Optional[str] = None
    notes: Optional[str] = None


@router.get("/accounts")
def list_accounts(db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "view"))):
    rid = current_user.restaurant_id or 1
    sync_realized_sales_to_income(db, rid)
    accs = db.query(FinancialAccount).filter(FinancialAccount.restaurant_id == rid, FinancialAccount.is_active.is_(True)).order_by(FinancialAccount.id.asc()).all()
    return [
        {
            "id": a.id,
            "name": a.name,
            "account_type": a.account_type,
            "bank_name": a.bank_name,
            "account_number": a.account_number,
            "upi_id": a.upi_id,
            "opening_balance_paise": a.opening_balance_paise,
            "current_balance_paise": a.current_balance_paise,
            "is_default": a.is_default,
        }
        for a in accs
    ]


@router.post("/accounts")
def create_account(payload: AccountIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "create"))):
    rid = current_user.restaurant_id or 1
    acc = FinancialAccount(
        restaurant_id=rid,
        name=payload.name.strip(),
        account_type=payload.account_type,
        bank_name=payload.bank_name,
        account_number=payload.account_number,
        upi_id=payload.upi_id,
        opening_balance_paise=payload.opening_balance_paise,
        current_balance_paise=payload.opening_balance_paise,
    )
    db.add(acc)
    db.flush()
    log_finance_audit(db, rid, current_user.id, "ACCOUNT_CREATED", "financial_account", str(acc.id), payload.opening_balance_paise, acc.name)
    db.commit()
    return {"id": acc.id}


@router.post("/accounts/transfer")
def transfer_between_accounts(payload: TransferIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "edit"))):
    rid = current_user.restaurant_id or 1
    if payload.from_account_id == payload.to_account_id:
        raise HTTPException(400, "Source and destination accounts must be different")
    f_acc = db.query(FinancialAccount).filter(FinancialAccount.id == payload.from_account_id, FinancialAccount.restaurant_id == rid).first()
    t_acc = db.query(FinancialAccount).filter(FinancialAccount.id == payload.to_account_id, FinancialAccount.restaurant_id == rid).first()
    if not f_acc or not t_acc:
        raise HTTPException(404, "Account not found")

    tr = FinancialTransfer(
        restaurant_id=rid,
        from_account_id=f_acc.id,
        to_account_id=t_acc.id,
        transfer_type=payload.transfer_type,
        amount_paise=payload.amount_paise,
        reference_number=payload.reference_number,
        notes=payload.notes,
        created_by_id=current_user.id,
    )
    db.add(tr)
    db.flush()
    # Transfers never count as Income or Expense
    record_account_transaction(
        db, rid, f_acc, "ACCOUNT_TRANSFER", "DEBIT", payload.amount_paise,
        f_acc.account_type, payload.transfer_type, f"Transfer to {t_acc.name}: {payload.notes or ''}",
        "TRANSFER", str(tr.id), utcnow(), current_user.id,
    )
    record_account_transaction(
        db, rid, t_acc, "ACCOUNT_TRANSFER", "CREDIT", payload.amount_paise,
        t_acc.account_type, payload.transfer_type, f"Transfer from {f_acc.name}: {payload.notes or ''}",
        "TRANSFER", str(tr.id), utcnow(), current_user.id,
    )
    log_finance_audit(db, rid, current_user.id, "ACCOUNT_TRANSFER", "financial_transfer", str(tr.id), payload.amount_paise, f"{f_acc.name} -> {t_acc.name}")
    db.commit()
    return {"id": tr.id}


@router.get("/transactions")
def list_transactions(
    search: Optional[str] = Query(None),
    transaction_type: Optional[str] = Query(None),
    account_id: Optional[int] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("finance", "view")),
):
    rid = current_user.restaurant_id or 1
    sync_realized_sales_to_income(db, rid)
    q = (
        db.query(AccountTransaction)
        .options(joinedload(AccountTransaction.account), joinedload(AccountTransaction.created_by))
        .filter(AccountTransaction.restaurant_id == rid)
    )
    if transaction_type and transaction_type != "ALL":
        q = q.filter(AccountTransaction.transaction_type == transaction_type)
    if account_id:
        q = q.filter(AccountTransaction.account_id == account_id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((AccountTransaction.description.ilike(like)) | (AccountTransaction.reference_id.ilike(like)) | (AccountTransaction.category_name.ilike(like)))
    sd = _parse_date(start_date)
    ed = _parse_date(end_date, end_of_day=True)
    if sd:
        q = q.filter(AccountTransaction.transaction_date >= sd)
    if ed:
        q = q.filter(AccountTransaction.transaction_date <= ed)
    rows = q.order_by(AccountTransaction.transaction_date.desc(), AccountTransaction.id.desc()).limit(500).all()
    return [
        {
            "id": t.id,
            "transaction_date": t.transaction_date.isoformat() if t.transaction_date else None,
            "description": t.description,
            "category_name": t.category_name,
            "transaction_type": t.transaction_type,
            "direction": t.direction,
            "payment_method": t.payment_method,
            "amount_paise": t.amount_paise,
            "balance_after_paise": t.balance_after_paise,
            "account_name": t.account.name if t.account else "-",
            "reference": f"{t.reference_type or ''} {t.reference_id or ''}".strip(),
            "created_by": t.created_by.full_name if t.created_by else "System",
        }
        for t in rows
    ]


# ---------------------------------------------------------------------------
# 6. PROFIT & LOSS + 13 FINANCIAL REPORTS
# ---------------------------------------------------------------------------
@router.get("/profit-loss")
def get_profit_loss(
    range_key: str = Query("this_month"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("finance", "view")),
):
    rid = current_user.restaurant_id or 1
    sd, ed = _resolve_range(range_key, start_date, end_date)
    return compute_profit_and_loss(db, rid, sd, ed)


@router.get("/reports/{report_type}")
def get_financial_report(
    report_type: str,
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("finance", "view")),
):
    rid = current_user.restaurant_id or 1
    sd, ed = _resolve_range("custom" if start_date else "this_month", start_date, end_date)

    if report_type in ("daily-income", "monthly-income"):
        rows = list_incomes(start_date=sd.isoformat(), end_date=ed.isoformat(), db=db, current_user=current_user)
        return {"report": report_type, "rows": rows}

    if report_type in ("daily-expense", "monthly-expense"):
        rows = list_expenses(start_date=sd.isoformat(), end_date=ed.isoformat(), db=db, current_user=current_user)
        return {"report": report_type, "rows": [{k: v for k, v in r.items() if k != "payments"} for r in rows]}

    if report_type == "category-expense":
        exps = db.query(ExpenseEntry).options(joinedload(ExpenseEntry.category)).filter(ExpenseEntry.restaurant_id == rid, ExpenseEntry.expense_date >= sd, ExpenseEntry.expense_date <= ed).all()
        agg = defaultdict(lambda: {"total_paise": 0, "paid_paise": 0, "count": 0})
        for e in exps:
            key = f"{e.category.group_name if e.category else 'OTHER'} - {e.category.name if e.category else 'Other'}"
            agg[key]["total_paise"] += e.amount_paise
            agg[key]["paid_paise"] += e.paid_amount_paise
            agg[key]["count"] += 1
        return {"report": report_type, "rows": [{"category": k, **v} for k, v in agg.items()]}

    if report_type == "profit-loss":
        pnl = compute_profit_and_loss(db, rid, sd, ed)
        return {"report": report_type, "rows": [{"metric": k.replace("_", " ").title(), "value": v} for k, v in pnl.items()]}

    if report_type in ("cash-flow", "cash-bank-ledger"):
        rows = list_transactions(start_date=sd.isoformat(), end_date=ed.isoformat(), db=db, current_user=current_user)
        return {"report": report_type, "rows": rows}

    if report_type == "outstanding-expense":
        exps = db.query(ExpenseEntry).options(joinedload(ExpenseEntry.category)).filter(ExpenseEntry.restaurant_id == rid, ExpenseEntry.balance_paise > 0).all()
        return {"report": report_type, "rows": [{"title": e.title, "vendor": e.vendor_name or "-", "amount_paise": e.amount_paise, "paid_paise": e.paid_amount_paise, "balance_paise": e.balance_paise, "status": e.payment_status} for e in exps]}

    if report_type == "vendor-payment":
        exps = db.query(ExpenseEntry).filter(ExpenseEntry.restaurant_id == rid, ExpenseEntry.expense_date >= sd, ExpenseEntry.expense_date <= ed).all()
        agg = defaultdict(lambda: {"total_paise": 0, "paid_paise": 0, "balance_paise": 0})
        for e in exps:
            v = e.vendor_name or "General Vendor"
            agg[v]["total_paise"] += e.amount_paise
            agg[v]["paid_paise"] += e.paid_amount_paise
            agg[v]["balance_paise"] += e.balance_paise
        return {"report": report_type, "rows": [{"vendor": k, **v} for k, v in agg.items()]}

    if report_type == "recurring-expense":
        return {"report": report_type, "rows": list_recurring(db=db, current_user=current_user)}

    if report_type == "payment-method":
        txs = db.query(AccountTransaction).filter(AccountTransaction.restaurant_id == rid, AccountTransaction.transaction_date >= sd, AccountTransaction.transaction_date <= ed).all()
        agg = defaultdict(lambda: {"credit_paise": 0, "debit_paise": 0})
        for t in txs:
            m = t.payment_method or "CASH"
            if t.direction == "CREDIT":
                agg[m]["credit_paise"] += t.amount_paise
            else:
                agg[m]["debit_paise"] += t.amount_paise
        return {"report": report_type, "rows": [{"payment_method": k, **v} for k, v in agg.items()]}

    if report_type == "monthly-comparison":
        now = utcnow()
        rows = []
        for i in range(5, -1, -1):
            y = now.year
            m = now.month - i
            while m <= 0:
                m += 12
                y -= 1
            ms = now.replace(year=y, month=m, day=1, hour=0, minute=0, second=0, microsecond=0)
            me = (ms + timedelta(days=32)).replace(day=1) - timedelta(seconds=1)
            pnl = compute_profit_and_loss(db, rid, ms, me)
            rows.append({"month": ms.strftime("%b %Y"), "net_sales_paise": pnl["net_sales_paise"], "cogs_paise": pnl["cogs_paise"], "expenses_paise": pnl["operating_expenses_paise"] + pnl["financial_expenses_paise"], "net_profit_paise": pnl["net_profit_paise"]})
        return {"report": report_type, "rows": rows}

    raise HTTPException(404, "Unknown report type")


# ---------------------------------------------------------------------------
# 7. FINANCE SETTINGS & AUDIT LOGS
# ---------------------------------------------------------------------------
class FinanceSettingsIn(BaseModel):
    default_currency: str = "INR"
    financial_year_start_month: int = 4
    expense_approval_required: bool = False
    income_approval_required: bool = False
    accounting_recognition_method: str = "CASH"
    recurring_reminders_enabled: bool = True
    default_cash_account_id: Optional[int] = None
    default_bank_account_id: Optional[int] = None
    default_upi_account_id: Optional[int] = None


@router.get("/settings")
def get_fin_settings(db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "view"))):
    s = get_or_create_finance_settings(db, current_user.restaurant_id or 1)
    return {
        "default_currency": s.default_currency,
        "financial_year_start_month": s.financial_year_start_month,
        "expense_approval_required": s.expense_approval_required,
        "income_approval_required": s.income_approval_required,
        "accounting_recognition_method": s.accounting_recognition_method,
        "recurring_reminders_enabled": s.recurring_reminders_enabled,
        "default_cash_account_id": s.default_cash_account_id,
        "default_bank_account_id": s.default_bank_account_id,
        "default_upi_account_id": s.default_upi_account_id,
    }


@router.put("/settings")
def update_fin_settings(payload: FinanceSettingsIn, db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "manage"))):
    rid = current_user.restaurant_id or 1
    s = get_or_create_finance_settings(db, rid)
    for k, v in payload.model_dump().items():
        setattr(s, k, v)
    log_finance_audit(db, rid, current_user.id, "FINANCE_SETTINGS_UPDATED", "finance_settings", str(s.id), None, payload.accounting_recognition_method)
    db.commit()
    return payload.model_dump()


@router.get("/audit-logs")
def list_finance_audit_logs(db: Session = Depends(get_db), current_user: User = Depends(require_permission("finance", "view"))):
    rid = current_user.restaurant_id or 1
    rows = db.query(FinanceAuditLog).options(joinedload(FinanceAuditLog.user)).filter(FinanceAuditLog.restaurant_id == rid).order_by(FinanceAuditLog.id.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "amount_paise": l.amount_paise,
            "details": l.details,
            "user_name": l.user.full_name if l.user else "System",
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in rows
    ]
