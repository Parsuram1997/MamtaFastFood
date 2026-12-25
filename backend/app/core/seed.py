from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models.auth import Restaurant, Role, Staff, User
from app.models.menu import Category, Product, ProductVariant
from app.models.settings import BusinessHour, RestaurantSettings, WhatsAppIntegration
from app.models.tables import DiningTable
from app.models.inventory import (
    InventoryCategory,
    InventorySettings,
    InventoryUnit,
    UnitConversion,
)
from app.models.finance import (
    ExpenseCategory,
    FinanceSettings,
    FinancialAccount,
    IncomeCategory,
)


def ensure_schema_upgrades(db: Session) -> None:
    """Safely add new columns to existing tables and backfill default variants without data loss."""
    bind = db.get_bind()
    inspector = inspect(bind)

    if "products" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("products")}
        alters = [
            ("short_description", "TEXT"),
            ("detailed_description", "TEXT"),
            ("food_type", "VARCHAR(20) NOT NULL DEFAULT 'NON_VEG'"),
            ("serving_type", "VARCHAR(20) NOT NULL DEFAULT 'SINGLE'"),
            ("discount_percent", "INTEGER NOT NULL DEFAULT 0"),
            ("preparation_time", "INTEGER NOT NULL DEFAULT 15"),
        ]
        for col_name, col_def in alters:
            if col_name not in cols:
                db.execute(text(f"ALTER TABLE products ADD COLUMN {col_name} {col_def}"))

    if "product_variants" in inspector.get_table_names():
        pv_cols = {c["name"] for c in inspector.get_columns("product_variants")}
        if "discount_percent" not in pv_cols:
            db.execute(text("ALTER TABLE product_variants ADD COLUMN discount_percent INTEGER NOT NULL DEFAULT 0"))

    if "restaurant_settings" in inspector.get_table_names():
        rs_cols = {c["name"] for c in inspector.get_columns("restaurant_settings")}
        if "gst_number" not in rs_cols:
            db.execute(text("ALTER TABLE restaurant_settings ADD COLUMN gst_number VARCHAR(30)"))
        if "tax_inclusive" not in rs_cols:
            db.execute(text("ALTER TABLE restaurant_settings ADD COLUMN tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE"))

    if "order_items" in inspector.get_table_names():
        oi_cols = {c["name"] for c in inspector.get_columns("order_items")}
        if "variant_id" not in oi_cols:
            db.execute(text("ALTER TABLE order_items ADD COLUMN variant_id INTEGER"))
        if "variant_name" not in oi_cols:
            db.execute(text("ALTER TABLE order_items ADD COLUMN variant_name VARCHAR(80)"))

    if "delivery_zones" in inspector.get_table_names():
        dz_cols = {c["name"] for c in inspector.get_columns("delivery_zones")}
        if "max_distance_km" not in dz_cols:
            db.execute(text("ALTER TABLE delivery_zones ADD COLUMN max_distance_km INTEGER"))
        if "delivery_until_time" not in dz_cols:
            db.execute(text("ALTER TABLE delivery_zones ADD COLUMN delivery_until_time VARCHAR(10)"))

    if "delivery_assignments" in inspector.get_table_names():
        da_cols = {c["name"] for c in inspector.get_columns("delivery_assignments")}
        for col_name, col_def in [
            ("delivery_staff_id", "INTEGER"),
            ("zone_id", "INTEGER"),
            ("failure_reason", "TEXT"),
            ("updated_at", "DATETIME"),
        ]:
            if col_name not in da_cols:
                db.execute(text(f"ALTER TABLE delivery_assignments ADD COLUMN {col_name} {col_def}"))

    if "customers" in inspector.get_table_names():
        c_cols = {c["name"] for c in inspector.get_columns("customers")}
        if "notes" not in c_cols:
            db.execute(text("ALTER TABLE customers ADD COLUMN notes TEXT"))

    if "payments" in inspector.get_table_names():
        p_cols = {c["name"] for c in inspector.get_columns("payments")}
        for col_name, col_def in [
            ("paid_amount_paise", "INTEGER NOT NULL DEFAULT 0"),
            ("verification_status", "VARCHAR(30) NOT NULL DEFAULT 'PENDING_VERIFICATION'"),
            ("screenshot_url", "VARCHAR(500)"),
            ("notes", "TEXT"),
            ("received_by_id", "INTEGER"),
        ]:
            if col_name not in p_cols:
                db.execute(text(f"ALTER TABLE payments ADD COLUMN {col_name} {col_def}"))

    if "restaurant_settings" in inspector.get_table_names():
        rs_cols = {c["name"] for c in inspector.get_columns("restaurant_settings")}
        rs_alters = [
            ("business_email", "VARCHAR(150)"),
            ("city", "VARCHAR(80)"),
            ("state", "VARCHAR(80)"),
            ("pin_code", "VARCHAR(20)"),
            ("description", "TEXT"),
            ("temporary_closed", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("vacation_mode", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("holiday_message", "TEXT"),
            ("free_delivery_above_paise", "INTEGER NOT NULL DEFAULT 0"),
            ("estimated_delivery_minutes", "INTEGER NOT NULL DEFAULT 30"),
            ("max_delivery_distance_km", "INTEGER NOT NULL DEFAULT 10"),
            ("delivery_instructions", "TEXT"),
            ("order_acceptance_mode", "VARCHAR(20) NOT NULL DEFAULT 'MANUAL'"),
            ("max_pending_orders", "INTEGER NOT NULL DEFAULT 50"),
            ("allow_preorders", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("allow_orders_when_closed", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("cancellation_policy", "TEXT"),
            ("cod_enabled", "BOOLEAN NOT NULL DEFAULT TRUE"),
            ("cop_enabled", "BOOLEAN NOT NULL DEFAULT TRUE"),
            ("upi_enabled", "BOOLEAN NOT NULL DEFAULT TRUE"),
            ("upi_id", "VARCHAR(120)"),
            ("upi_qr_url", "VARCHAR(500)"),
            ("payment_instructions", "TEXT"),
            ("payment_verification_mode", "VARCHAR(30) NOT NULL DEFAULT 'MANUAL'"),
            ("notify_preferences_json", "TEXT"),
            ("currency", "VARCHAR(10) NOT NULL DEFAULT 'INR'"),
            ("currency_symbol", "VARCHAR(10) NOT NULL DEFAULT '₹'"),
            ("timezone", "VARCHAR(50) NOT NULL DEFAULT 'Asia/Kolkata'"),
            ("date_format", "VARCHAR(20) NOT NULL DEFAULT 'DD/MM/YYYY'"),
            ("time_format", "VARCHAR(10) NOT NULL DEFAULT '12h'"),
            ("default_language", "VARCHAR(20) NOT NULL DEFAULT 'en'"),
            ("tax_enabled", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("tax_rate_percent", "INTEGER NOT NULL DEFAULT 0"),
            ("invoice_prefix", "VARCHAR(20) NOT NULL DEFAULT 'INV'"),
            ("order_id_prefix", "VARCHAR(20) NOT NULL DEFAULT 'MFF'"),
            ("owner_name", "VARCHAR(150)"),
        ]
        for col_name, col_def in rs_alters:
            if col_name not in rs_cols:
                db.execute(text(f"ALTER TABLE restaurant_settings ADD COLUMN {col_name} {col_def}"))

    if "roles" in inspector.get_table_names():
        r_cols = {c["name"] for c in inspector.get_columns("roles")}
        for col_name, col_def in [
            ("permissions_json", "TEXT"),
            ("is_system", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("restaurant_id", "INTEGER NOT NULL DEFAULT 1"),
        ]:
            if col_name not in r_cols:
                db.execute(text(f"ALTER TABLE roles ADD COLUMN {col_name} {col_def}"))

    for tbl in (
        "staff",
        "audit_logs",
        "delivery_zones",
        "delivery_staff",
        "payments",
        "refunds",
        "expenses",
        "delivery_assignments",
        "business_hours",
        "whatsapp_integrations",
        "whatsapp_messages",
    ):
        if tbl in inspector.get_table_names():
            t_cols = {c["name"] for c in inspector.get_columns(tbl)}
            if "restaurant_id" not in t_cols:
                db.execute(text(f"ALTER TABLE {tbl} ADD COLUMN restaurant_id INTEGER NOT NULL DEFAULT 1"))

    if bind.dialect.name == "postgresql":
        for constraint_sql in [
            "ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_name_key",
            "ALTER TABLE business_hours DROP CONSTRAINT IF EXISTS business_hours_day_of_week_key",
            "ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_whatsapp_number_key",
            "ALTER TABLE delivery_zones DROP CONSTRAINT IF EXISTS delivery_zones_name_key",
        ]:
            try:
                db.execute(text(constraint_sql))
            except Exception:
                pass

    if "staff" in inspector.get_table_names():
        s_cols = {c["name"] for c in inspector.get_columns("staff")}
        for col_name, col_def in [
            ("department", "VARCHAR(80) NOT NULL DEFAULT 'Operations'"),
            ("joining_date", "VARCHAR(20)"),
            ("address", "TEXT"),
            ("photo_url", "VARCHAR(500)"),
        ]:
            if col_name not in s_cols:
                db.execute(text(f"ALTER TABLE staff ADD COLUMN {col_name} {col_def}"))

    if "audit_logs" in inspector.get_table_names():
        al_cols = {c["name"] for c in inspector.get_columns("audit_logs")}
        for col_name, col_def in [
            ("staff_name", "VARCHAR(120)"),
            ("module", "VARCHAR(80)"),
            ("previous_value", "TEXT"),
            ("new_value", "TEXT"),
        ]:
            if col_name not in al_cols:
                db.execute(text(f"ALTER TABLE audit_logs ADD COLUMN {col_name} {col_def}"))

    if "orders" in inspector.get_table_names():
        o_cols = {c["name"] for c in inspector.get_columns("orders")}
        if "restaurant_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN restaurant_id INTEGER NOT NULL DEFAULT 1"))
        if "idempotency_key" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN idempotency_key VARCHAR(80)"))
        if "table_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN table_id INTEGER"))
        if "session_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN session_id INTEGER"))
        if "kot_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN kot_id INTEGER"))

    for tbl in ("users", "categories", "products", "customers", "restaurant_settings"):
        if tbl in inspector.get_table_names():
            t_cols = {c["name"] for c in inspector.get_columns(tbl)}
            if "restaurant_id" not in t_cols:
                db.execute(text(f"ALTER TABLE {tbl} ADD COLUMN restaurant_id INTEGER NOT NULL DEFAULT 1"))

    if "dining_tables" in inspector.get_table_names():
        dt_cols = {c["name"] for c in inspector.get_columns("dining_tables")}
        if "allow_seat_sharing" not in dt_cols:
            db.execute(text("ALTER TABLE dining_tables ADD COLUMN allow_seat_sharing BOOLEAN NOT NULL DEFAULT FALSE"))

    if "inventory_items" in inspector.get_table_names():
        inv_cols = {c["name"] for c in inspector.get_columns("inventory_items")}
        inv_alters = [
            ("restaurant_id", "INTEGER NOT NULL DEFAULT 1"),
            ("item_code", "VARCHAR(50)"),
            ("category_id", "INTEGER"),
            ("image_url", "VARCHAR(500)"),
            ("description", "TEXT"),
            ("base_unit_id", "INTEGER"),
            ("purchase_unit_id", "INTEGER"),
            ("conversion_factor", "FLOAT NOT NULL DEFAULT 1.0"),
            ("purchase_price_paise", "INTEGER NOT NULL DEFAULT 0"),
            ("average_cost_paise", "INTEGER NOT NULL DEFAULT 0"),
            ("opening_stock", "FLOAT NOT NULL DEFAULT 0.0"),
            ("current_stock", "FLOAT NOT NULL DEFAULT 0.0"),
            ("min_stock", "FLOAT NOT NULL DEFAULT 0.0"),
            ("max_stock", "FLOAT NOT NULL DEFAULT 0.0"),
            ("reorder_level", "FLOAT NOT NULL DEFAULT 0.0"),
            ("preferred_supplier_id", "INTEGER"),
            ("expiry_tracking", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("status", "VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'"),
        ]
        for col_name, col_def in inv_alters:
            if col_name not in inv_cols:
                db.execute(text(f"ALTER TABLE inventory_items ADD COLUMN {col_name} {col_def}"))

    if "restaurants" in inspector.get_table_names():
        if not db.query(Restaurant).first():
            db.add(Restaurant(name="Mamta Fast Food Center", slug="mamtafastfood", is_active=True))

    db.commit()

    # Backfill default variant for any existing product that has no variants yet
    products = db.query(Product).all()
    for p in products:
        if not p.short_description and p.description:
            p.short_description = p.description
        has_variant = db.query(ProductVariant).filter(ProductVariant.product_id == p.id).first()
        if not has_variant:
            db.add(
                ProductVariant(
                    product_id=p.id,
                    variant_name="Regular",
                    price_paise=p.price_paise,
                    is_enabled=True,
                    sort_order=1,
                )
            )
    if "orders" in inspector.get_table_names():
        o_cols = {c["name"] for c in inspector.get_columns("orders")}
        if "restaurant_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN restaurant_id INTEGER NOT NULL DEFAULT 1"))
        if "idempotency_key" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN idempotency_key VARCHAR(80)"))
        if "table_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN table_id INTEGER"))
        if "session_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN session_id INTEGER"))
        if "kot_id" not in o_cols:
            db.execute(text("ALTER TABLE orders ADD COLUMN kot_id INTEGER"))

    for tbl in ("users", "categories", "products", "customers", "restaurant_settings"):
        if tbl in inspector.get_table_names():
            t_cols = {c["name"] for c in inspector.get_columns(tbl)}
            if "restaurant_id" not in t_cols:
                db.execute(text(f"ALTER TABLE {tbl} ADD COLUMN restaurant_id INTEGER NOT NULL DEFAULT 1"))

    if "restaurants" in inspector.get_table_names():
        if not db.query(Restaurant).first():
            db.add(Restaurant(name="Mamta Fast Food Center", slug="mamtafastfood", is_active=True))

    db.commit()


def seed_initial_data(db: Session) -> None:
    """Seed initial roles, owner/staff accounts, restaurant settings, and business hours."""
    import json
    from app.api.deps import DEFAULT_ROLE_PERMISSIONS

    role_defs = [
        ("OWNER", "Full access to all restaurant settings, reports, and staff", True),
        ("ORDER_MANAGER", "Manage dashboard, live orders, customers, limited payments, and delivery", False),
        ("KITCHEN_STAFF", "View assigned kitchen orders, items, and update preparing/ready status", False),
        ("DELIVERY_BOY", "View assigned deliveries, customer address, and update delivery status", False),
        ("STAFF", "Manage incoming orders, preparation status, and deliveries", False),
    ]
    roles_by_name: dict[str, Role] = {}
    for r_name, r_desc, r_sys in role_defs:
        r_obj = db.query(Role).filter(Role.name == r_name).first()
        if not r_obj:
            r_obj = Role(
                name=r_name,
                description=r_desc,
                permissions_json=json.dumps(DEFAULT_ROLE_PERMISSIONS[r_name]),
                is_system=r_sys,
            )
            db.add(r_obj)
        else:
            if not r_obj.permissions_json:
                r_obj.permissions_json = json.dumps(DEFAULT_ROLE_PERMISSIONS[r_name])
            if r_sys and not r_obj.is_system:
                r_obj.is_system = True
        roles_by_name[r_name] = r_obj

    owner_role = roles_by_name["OWNER"]
    staff_role = roles_by_name["STAFF"]

    db.flush()

    has_owner = db.query(User).filter(User.role_id == owner_role.id).first()
    if not has_owner and not db.query(User).filter((User.username == "owner") | (User.email == "owner@mamtafastfood.in")).first():
        owner_user = User(
            username="owner",
            email="owner@mamtafastfood.in",
            full_name="Mamta Owner",
            phone="9876543210",
            hashed_password=get_password_hash("Admin@123"),
            role_id=owner_role.id,
            is_active=True,
        )
        db.add(owner_user)

    # Two brothers' separate staff accounts
    for idx, (uname, fname, code) in enumerate(
        [
            ("brother1", "Rahul (Kitchen & Orders)", "EMP-001"),
            ("brother2", "Rohit (Orders & Delivery)", "EMP-002"),
        ],
        start=1,
    ):
        if not db.query(User).filter((User.username == uname) | (User.email == f"{uname}@mamtafastfood.in")).first() and not db.query(Staff).filter(Staff.employee_code == code).first():
            staff_user = User(
                username=uname,
                email=f"{uname}@mamtafastfood.in",
                full_name=fname,
                phone=f"987654321{idx}",
                hashed_password=get_password_hash("Staff@123"),
                role_id=staff_role.id,
                is_active=True,
            )
            db.add(staff_user)
            db.flush()
            db.add(
                Staff(
                    user_id=staff_user.id,
                    employee_code=code,
                    designation="Co-Manager / Staff",
                    can_manage_delivery=True,
                    can_update_orders=True,
                )
            )

    if not db.query(RestaurantSettings).first():
        db.add(
            RestaurantSettings(
                restaurant_name="Mamta Fast Food Center",
                tagline="Har Bite Mein Swad!",
                is_open=True,
                delivery_enabled=True,
                pickup_enabled=True,
                default_delivery_charge_paise=2000,
                min_order_amount_paise=5000,
                estimated_prep_minutes=20,
            )
        )

    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    for day in days:
        if not db.query(BusinessHour).filter(BusinessHour.day_of_week == day).first():
            db.add(BusinessHour(day_of_week=day, open_time="10:00", close_time="22:30", is_closed=False))

    if not db.query(WhatsAppIntegration).first():
        db.add(WhatsAppIntegration(provider="AISENSY", status="NOT_CONNECTED"))

    # Seed initial categories and products
    if not db.query(Category).first():
        egg_cat = Category(name="Egg Items", description="Freshly prepared egg snacks & rolls", sort_order=1)
        chicken_cat = Category(name="Chicken Items", description="Crispy & spicy chicken specials", sort_order=2)
        special_cat = Category(name="Special Items", description="Chef's special fast food items", sort_order=3)
        db.add_all([egg_cat, chicken_cat, special_cat])
        db.flush()

        initial_products = [
            ("Egg Roll", egg_cat.id, 5000, "Classic Kolkata-style flaky paratha roll with double egg & spices", 1),
            ("Boiled Egg", egg_cat.id, 2000, "2 boiled eggs served with black salt & masala", 2),
            ("Egg Pouch", egg_cat.id, 3000, "Half-fry / poached egg seasoned with pepper & herbs", 3),
            ("Chicken Roll", chicken_cat.id, 8000, "Juicy spiced chicken wrapped in crispy paratha", 4),
            ("Chicken Pakoda", chicken_cat.id, 9000, "Crispy deep-fried boneless chicken bites", 5),
            ("Chilli Chicken", special_cat.id, 14000, "Spicy Indo-Chinese chilli chicken tossed with peppers", 6),
        ]
        for name, cat_id, price_paise, desc, order in initial_products:
            db.add(
                Product(
                    name=name,
                    category_id=cat_id,
                    price_paise=price_paise,
                    description=desc,
                    is_available=True,
                    in_stock=True,
                    sort_order=order,
                )
            )

    if not db.query(DiningTable).first():
        for num, cap, sec in [
            ("T-01", 4, "Main Hall"),
            ("T-02", 4, "Main Hall"),
            ("T-03", 4, "Main Hall"),
            ("T-04", 6, "Main Hall"),
            ("T-05", 4, "Main Hall"),
            ("T-06", 4, "Main Hall"),
            ("T-07", 2, "Garden"),
            ("T-08", 6, "Family Room"),
        ]:
            db.add(DiningTable(restaurant_id=1, table_number=num, capacity=cap, section=sec, status="AVAILABLE"))

    # Seed default Inventory Categories, Units, Conversions & Settings
    if not db.query(InventoryCategory).first():
        default_inv_cats = [
            "Chicken & Meat",
            "Eggs",
            "Vegetables",
            "Fruits",
            "Dairy",
            "Grocery",
            "Spices",
            "Cooking Oil",
            "Beverages",
            "Packaging",
            "Cleaning Materials",
            "Other",
        ]
        for cat_name in default_inv_cats:
            db.add(InventoryCategory(restaurant_id=1, name=cat_name, is_active=True))

    if not db.query(InventoryUnit).first():
        unit_defs = [
            ("Gram", "GM", "WEIGHT", True),
            ("Kilogram", "KG", "WEIGHT", False),
            ("Millilitre", "ML", "VOLUME", True),
            ("Litre", "Litre", "VOLUME", False),
            ("Piece", "PCS", "QUANTITY", True),
            ("Packet", "PKT", "QUANTITY", False),
            ("Box", "BOX", "QUANTITY", False),
            ("Bottle", "BTL", "QUANTITY", False),
            ("Dozen", "DOZ", "QUANTITY", False),
        ]
        unit_map = {}
        for uname, ushort, utype, ubase in unit_defs:
            u = InventoryUnit(restaurant_id=1, name=uname, short_name=ushort, unit_type=utype, is_base=ubase, is_active=True)
            db.add(u)
            unit_map[ushort] = u
        db.flush()

        for f_short, t_short, factor in [
            ("KG", "GM", 1000.0),
            ("Litre", "ML", 1000.0),
            ("DOZ", "PCS", 12.0),
        ]:
            db.add(
                UnitConversion(
                    restaurant_id=1,
                    from_unit_id=unit_map[f_short].id,
                    to_unit_id=unit_map[t_short].id,
                    factor=factor,
                )
            )

    if not db.query(InventorySettings).first():
        db.add(InventorySettings(restaurant_id=1))

    # Seed Finance Management Defaults
    if not db.query(IncomeCategory).first():
        for name, code in [
            ("Dine-In Sales", "DINE_IN"),
            ("Takeaway Sales", "TAKEAWAY"),
            ("WhatsApp Orders", "WHATSAPP"),
            ("Online Delivery", "ONLINE_DELIVERY"),
            ("Catering", "CATERING"),
            ("Other Sales", "OTHER_SALES"),
            ("Other Income", "OTHER_INCOME"),
        ]:
            db.add(IncomeCategory(restaurant_id=1, name=name, source_code=code, is_system=True, is_active=True))

    if not db.query(ExpenseCategory).first():
        default_exp_cats = [
            ("SHOP", "Shop Rent"),
            ("SHOP", "Electricity Bill"),
            ("SHOP", "Water Bill"),
            ("SHOP", "Internet Bill"),
            ("SHOP", "Gas Connection"),
            ("SHOP", "Shop Maintenance"),
            ("SHOP", "Repair Expenses"),
            ("STAFF", "Staff Salary"),
            ("STAFF", "Chef Salary"),
            ("STAFF", "Helper Salary"),
            ("STAFF", "Delivery Boy Salary"),
            ("STAFF", "Staff Bonus"),
            ("STAFF", "Staff Food"),
            ("STAFF", "Staff Uniform"),
            ("KITCHEN", "Gas Cylinder"),
            ("KITCHEN", "Cleaning Materials"),
            ("KITCHEN", "Kitchen Consumables"),
            ("KITCHEN", "Packaging Materials"),
            ("KITCHEN", "Tissue Paper"),
            ("KITCHEN", "Disposable Plates"),
            ("KITCHEN", "Drinking Water"),
            ("KITCHEN", "Kitchen Equipment"),
            ("MARKETING", "Facebook Ads"),
            ("MARKETING", "Instagram Ads"),
            ("MARKETING", "Google Ads"),
            ("MARKETING", "Banner Printing"),
            ("MARKETING", "Pamphlet Printing"),
            ("MARKETING", "Promotional Expenses"),
            ("DELIVERY", "Petrol"),
            ("DELIVERY", "Diesel"),
            ("DELIVERY", "Vehicle Maintenance"),
            ("DELIVERY", "Delivery Charges"),
            ("DELIVERY", "Delivery Commission"),
            ("DELIVERY", "Courier Charges"),
            ("ADMINISTRATIVE", "Software Subscription"),
            ("ADMINISTRATIVE", "WhatsApp API Charges"),
            ("ADMINISTRATIVE", "POS Charges"),
            ("ADMINISTRATIVE", "Accounting Fees"),
            ("ADMINISTRATIVE", "Bank Charges"),
            ("ADMINISTRATIVE", "License Fees"),
            ("ADMINISTRATIVE", "Office Supplies"),
            ("FINANCIAL", "Loan Interest"),
            ("FINANCIAL", "Bank Interest"),
            ("FINANCIAL", "Insurance"),
            ("FINANCIAL", "Penalty"),
            ("FINANCIAL", "Late Fees"),
            ("FINANCIAL", "Other Financial Charges"),
            ("OTHER", "Miscellaneous"),
            ("OTHER", "Custom Expenses"),
        ]
        for grp, cname in default_exp_cats:
            db.add(ExpenseCategory(restaurant_id=1, group_name=grp, name=cname, is_system=True, is_active=True))

    if not db.query(FinancialAccount).first():
        cash_acc = FinancialAccount(restaurant_id=1, name="Cash in Hand", account_type="CASH", is_default=True)
        bank_acc = FinancialAccount(restaurant_id=1, name="Main Bank Account", account_type="BANK", is_default=False)
        upi_acc = FinancialAccount(restaurant_id=1, name="UPI Business Account", account_type="UPI", is_default=False)
        db.add_all([cash_acc, bank_acc, upi_acc])
        db.flush()
        db.add(
            FinanceSettings(
                restaurant_id=1,
                default_cash_account_id=cash_acc.id,
                default_bank_account_id=bank_acc.id,
                default_upi_account_id=upi_acc.id,
            )
        )
    elif not db.query(FinanceSettings).first():
        db.add(FinanceSettings(restaurant_id=1))

    # Multi-Tenant SaaS baseline seeding (Plans, Tenant #1 = Mama's Fastfood, PlatformAdmin)
    from app.core.config import settings
    from app.models.saas import (
        PlatformAdmin,
        SubscriptionPlan,
        Tenant,
        TenantDomain,
        TenantSetting,
        TenantSubscription,
        TenantUser,
    )
    from app.services.tenant_service import seed_default_plans

    seed_default_plans(db)
    db.flush()

    first_rest = db.query(Restaurant).order_by(Restaurant.id.asc()).first()
    if first_rest:
        tenant = db.query(Tenant).filter(Tenant.restaurant_id == first_rest.id).first()
        if not tenant:
            owner_user = (
                db.query(User)
                .join(Role)
                .filter(User.restaurant_id == first_rest.id, Role.name == "OWNER")
                .first()
            )
            tenant = Tenant(
                restaurant_id=first_rest.id,
                name=first_rest.name,
                slug=first_rest.slug,
                status="ACTIVE",
                owner_name=owner_user.full_name if owner_user else "Parsuram Naik",
                owner_phone=(owner_user.phone if owner_user and owner_user.phone else "8766910435"),
                owner_email=owner_user.email if owner_user else None,
                powered_by_enabled=True,
            )
            db.add(tenant)
            db.flush()

        domain_host = f"{tenant.slug}.{settings.PLATFORM_DOMAIN}"
        if not db.query(TenantDomain).filter(TenantDomain.domain == domain_host).first():
            db.add(
                TenantDomain(
                    tenant_id=tenant.id,
                    restaurant_id=first_rest.id,
                    domain=domain_host,
                    subdomain=tenant.slug,
                    is_primary=True,
                    is_verified=True,
                    ssl_status="ACTIVE",
                )
            )
        if not db.query(TenantSetting).filter(TenantSetting.tenant_id == tenant.id).first():
            db.add(TenantSetting(tenant_id=tenant.id, platform_branding_visible=True))

        if not db.query(TenantSubscription).filter(TenantSubscription.tenant_id == tenant.id).first():
            growth_plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == "GROWTH").first()
            if growth_plan:
                db.add(
                    TenantSubscription(
                        tenant_id=tenant.id,
                        plan_id=growth_plan.id,
                        billing_cycle="YEARLY",
                        status="ACTIVE",
                        auto_renew=True,
                    )
                )

        # Backfill TenantUser memberships for all existing users of Tenant #1
        existing_users = db.query(User).filter(User.restaurant_id == first_rest.id).all()
        for u in existing_users:
            has_membership = (
                db.query(TenantUser)
                .filter(TenantUser.tenant_id == tenant.id, TenantUser.user_id == u.id)
                .first()
            )
            if not has_membership:
                db.add(
                    TenantUser(
                        tenant_id=tenant.id,
                        restaurant_id=first_rest.id,
                        user_id=u.id,
                        role_id=u.role_id,
                        is_active=u.is_active,
                        is_default=True,
                    )
                )

    if not db.query(PlatformAdmin).filter(PlatformAdmin.phone == settings.SUPER_ADMIN_PHONE).first():
        db.add(
            PlatformAdmin(
                full_name="Platform Super Admin",
                phone=settings.SUPER_ADMIN_PHONE,
                role="SUPER_ADMIN",
                is_active=True,
            )
        )

    db.commit()
