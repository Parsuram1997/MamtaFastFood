from sqlalchemy import text
from sqlalchemy.orm import Session

TENANT_SCOPED_TABLES = [
    "roles",
    "users",
    "staff",
    "audit_logs",
    "categories",
    "products",
    "customers",
    "delivery_zones",
    "delivery_staff",
    "orders",
    "payments",
    "refunds",
    "expenses",
    "delivery_assignments",
    "restaurant_settings",
    "business_hours",
    "whatsapp_integrations",
    "whatsapp_messages",
    "dining_tables",
    "table_sessions",
    "table_kots",
    "table_reservations",
    "inventory_categories",
    "inventory_units",
    "unit_conversions",
    "suppliers",
    "inventory_items",
    "inventory_batches",
    "purchases",
    "supplier_payments",
    "recipes",
    "stock_movements",
    "stock_reservations",
    "wastage_records",
    "stock_adjustments",
    "stock_audits",
    "inventory_settings",
    "income_categories",
    "financial_accounts",
    "income_entries",
    "expense_categories",
    "expense_entries",
    "expense_payments",
    "recurring_expenses",
    "account_transactions",
    "financial_transfers",
    "finance_settings",
    "finance_audit_logs",
]


def enable_postgresql_rls(db: Session) -> dict[str, int]:
    """Enable PostgreSQL Row-Level Security on all tenant-scoped tables.

    Policies allow access when `app.current_tenant_id` is empty/unset (for platform/system
    maintenance) OR matches `restaurant_id::text`.
    """
    bind = db.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return {"applied": 0, "skipped": len(TENANT_SCOPED_TABLES)}

    applied = 0
    for table in TENANT_SCOPED_TABLES:
        policy_name = f"tenant_isolation_{table}"
        db.execute(text(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY"))
        db.execute(text(f"DROP POLICY IF EXISTS {policy_name} ON {table}"))
        db.execute(
            text(
                f"""
                CREATE POLICY {policy_name} ON {table}
                USING (
                    COALESCE(current_setting('app.current_tenant_id', true), '') = ''
                    OR restaurant_id::text = current_setting('app.current_tenant_id', true)
                )
                WITH CHECK (
                    COALESCE(current_setting('app.current_tenant_id', true), '') = ''
                    OR restaurant_id::text = current_setting('app.current_tenant_id', true)
                )
                """
            )
        )
        applied += 1

    db.commit()
    return {"applied": applied, "skipped": 0}
