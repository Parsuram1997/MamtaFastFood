from collections import defaultdict
from datetime import datetime, timezone
from sqlalchemy.orm import Session, joinedload

from app.models.auth import AuditLog
from app.models.menu import Product
from app.models.inventory import (
    InventoryItem,
    InventorySettings,
    Recipe,
    RecipeIngredient,
    StockMovement,
    StockReservation,
    UnitConversion,
    WastageRecord,
)

STAGE_RANK = {
    "NEW": 0,
    "CONFIRMED": 1,
    "ACCEPTED": 1,
    "PREPARING": 2,
    "READY_FOR_PICKUP": 3,
    "OUT_FOR_DELIVERY": 4,
    "DELIVERED": 5,
    "PICKED_UP": 5,
}


def get_or_create_inventory_settings(db: Session, restaurant_id: int = 1) -> InventorySettings:
    row = db.query(InventorySettings).filter(InventorySettings.restaurant_id == restaurant_id).first()
    if not row:
        row = InventorySettings(restaurant_id=restaurant_id)
        db.add(row)
        db.flush()
    return row


def get_unit_conversion_factor(db: Session, restaurant_id: int, from_unit_id: int | None, to_unit_id: int | None) -> float:
    if not from_unit_id or not to_unit_id or from_unit_id == to_unit_id:
        return 1.0
    direct = (
        db.query(UnitConversion)
        .filter(
            UnitConversion.restaurant_id == restaurant_id,
            UnitConversion.from_unit_id == from_unit_id,
            UnitConversion.to_unit_id == to_unit_id,
        )
        .first()
    )
    if direct and direct.factor > 0:
        return float(direct.factor)
    reverse = (
        db.query(UnitConversion)
        .filter(
            UnitConversion.restaurant_id == restaurant_id,
            UnitConversion.from_unit_id == to_unit_id,
            UnitConversion.to_unit_id == from_unit_id,
        )
        .first()
    )
    if reverse and reverse.factor > 0:
        return 1.0 / float(reverse.factor)
    return 1.0


def record_stock_change(
    db: Session,
    restaurant_id: int,
    item: InventoryItem,
    delta_base: float,
    tx_type: str,
    cost_paise: int = 0,
    ref_type: str | None = None,
    ref_id: str | None = None,
    user_id: int | None = None,
    notes: str | None = None,
    clamp_if_negative_disallowed: bool = False,
) -> StockMovement:
    settings = get_or_create_inventory_settings(db, restaurant_id)
    prev_bal = float(item.current_stock or 0.0)
    new_bal = round(prev_bal + float(delta_base), 4)

    if new_bal < 0 and not settings.allow_negative_stock:
        if clamp_if_negative_disallowed:
            new_bal = 0.0
            delta_base = -prev_bal
        else:
            raise ValueError(
                f"Insufficient stock for '{item.name}'. Available: {prev_bal}, Required: {abs(delta_base)}"
            )

    item.current_stock = new_bal
    item.quantity = int(round(new_bal))

    stock_in = round(delta_base, 4) if delta_base > 0 else 0.0
    stock_out = round(abs(delta_base), 4) if delta_base < 0 else 0.0

    mv = StockMovement(
        restaurant_id=restaurant_id,
        item_id=item.id,
        transaction_type=tx_type,
        stock_in=stock_in,
        stock_out=stock_out,
        previous_balance=round(prev_bal, 4),
        new_balance=round(new_bal, 4),
        cost_paise=int(cost_paise or 0),
        reference_type=ref_type,
        reference_id=str(ref_id) if ref_id is not None else None,
        notes=notes,
        performed_by_id=user_id,
    )
    db.add(mv)
    db.flush()
    sync_menu_stock_from_inventory(db, restaurant_id)

    if settings.low_stock_alerts_enabled and item.min_stock > 0 and new_bal <= item.min_stock and delta_base < 0:
        db.add(
            AuditLog(
                restaurant_id=restaurant_id,
                user_id=user_id,
                action="LOW_STOCK_ALERT",
                module="inventory",
                entity_type="inventory_item",
                entity_id=str(item.id),
                previous_value=str(round(prev_bal, 4)),
                new_value=str(round(new_bal, 4)),
                details=f"Low stock alert for {item.name}: {round(new_bal, 2)} remaining (min: {item.min_stock})",
            )
        )
    return mv


def sync_menu_stock_from_inventory(db: Session, restaurant_id: int = 1) -> None:
    """Auto-sync Product.in_stock with recipe ingredient availability."""
    recipes = (
        db.query(Recipe)
        .options(joinedload(Recipe.ingredients).joinedload(RecipeIngredient.item))
        .filter(Recipe.restaurant_id == restaurant_id, Recipe.is_active.is_(True))
        .all()
    )
    if not recipes:
        return

    by_product: dict[int, list[Recipe]] = defaultdict(list)
    for r in recipes:
        by_product[r.product_id].append(r)

    for prod_id, prod_recipes in by_product.items():
        prod = db.query(Product).filter(Product.id == prod_id, Product.restaurant_id == restaurant_id).first()
        if not prod:
            continue
        any_available = False
        for rec in prod_recipes:
            if not rec.ingredients:
                any_available = True
                break
            all_ok = all(
                ing.item is not None and float(ing.item.current_stock or 0.0) > 0.0
                for ing in rec.ingredients
            )
            if all_ok:
                any_available = True
                break
        prod.in_stock = any_available


def _compute_order_ingredients(db: Session, order, user_id: int | None = None) -> tuple[dict[int, float], list[str]]:
    rid = order.restaurant_id or 1
    required: dict[int, float] = defaultdict(float)
    missing_recipes: list[str] = []

    for oi in order.items:
        recipe = None
        if oi.variant_id:
            recipe = (
                db.query(Recipe)
                .options(joinedload(Recipe.ingredients))
                .filter(
                    Recipe.restaurant_id == rid,
                    Recipe.product_id == oi.product_id,
                    Recipe.variant_id == oi.variant_id,
                    Recipe.is_active.is_(True),
                )
                .first()
            )
        if not recipe:
            recipe = (
                db.query(Recipe)
                .options(joinedload(Recipe.ingredients))
                .filter(
                    Recipe.restaurant_id == rid,
                    Recipe.product_id == oi.product_id,
                    Recipe.variant_id.is_(None),
                    Recipe.is_active.is_(True),
                )
                .first()
            )
        if not recipe:
            missing_recipes.append(oi.product_name)
            db.add(
                AuditLog(
                    restaurant_id=rid,
                    user_id=user_id,
                    action="MISSING_RECIPE_WARNING",
                    module="inventory",
                    entity_type="product",
                    entity_id=str(oi.product_id),
                    details=f"No recipe configured for menu item '{oi.product_name}' (Order #{order.order_number})",
                )
            )
            continue

        yield_qty = max(float(recipe.yield_qty or 1.0), 0.0001)
        wastage_mult = 1.0 + (float(recipe.expected_wastage_percent or 0.0) / 100.0)
        for ing in recipe.ingredients:
            factor = float(ing.conversion_to_base or 1.0)
            qty_needed = float(oi.quantity or 1) * (float(ing.quantity or 0.0) * factor / yield_qty) * wastage_mult
            if qty_needed > 0:
                required[ing.item_id] += qty_needed

    return dict(required), missing_recipes


def process_order_inventory_on_status(
    db: Session,
    order,
    prev_status: str,
    new_status: str,
    user_id: int | None = None,
) -> dict:
    rid = order.restaurant_id or 1
    settings = get_or_create_inventory_settings(db, rid)
    if not settings.auto_deduction_enabled:
        return {"deducted": False, "reason": "auto_deduction_disabled"}

    # Handle Cancellation / Rejection
    if new_status in ("CANCELLED", "REJECTED"):
        existing_consumptions = (
            db.query(StockMovement)
            .filter(
                StockMovement.restaurant_id == rid,
                StockMovement.reference_type == "ORDER",
                StockMovement.reference_id == str(order.id),
                StockMovement.transaction_type == "ORDER_CONSUMPTION",
            )
            .all()
        )
        already_reversed = (
            db.query(StockMovement)
            .filter(
                StockMovement.restaurant_id == rid,
                StockMovement.reference_type == "ORDER",
                StockMovement.reference_id == str(order.id),
                StockMovement.notes.ilike("%ORDER_CANCEL_REVERSAL%"),
            )
            .first()
        )

        if existing_consumptions and not already_reversed:
            prep_started = prev_status in ("PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY")
            for mv in existing_consumptions:
                item = db.query(InventoryItem).filter(InventoryItem.id == mv.item_id).first()
                if not item:
                    continue
                if prep_started:
                    db.add(
                        WastageRecord(
                            restaurant_id=rid,
                            item_id=item.id,
                            quantity=mv.stock_out,
                            unit_id=item.base_unit_id,
                            base_quantity=mv.stock_out,
                            reason="KITCHEN_PREP",
                            wastage_date=datetime.now(timezone.utc),
                            cost_paise=mv.cost_paise,
                            employee_id=user_id,
                            status="APPROVED",
                            approved_by_id=user_id,
                            notes=f"Cancelled after preparation started (#{order.order_number})",
                        )
                    )
                else:
                    record_stock_change(
                        db,
                        rid,
                        item,
                        delta_base=float(mv.stock_out),
                        tx_type="MANUAL_ADJUSTMENT",
                        cost_paise=mv.cost_paise,
                        ref_type="ORDER",
                        ref_id=str(order.id),
                        user_id=user_id,
                        notes=f"ORDER_CANCEL_REVERSAL Order #{order.order_number}",
                    )

        # Release any active stock reservations
        active_res = (
            db.query(StockReservation)
            .filter(StockReservation.order_id == order.id, StockReservation.status == "RESERVED")
            .all()
        )
        for r in active_res:
            r.status = "RELEASED"
            item = db.query(InventoryItem).filter(InventoryItem.id == r.item_id).first()
            if item:
                db.add(
                    StockMovement(
                        restaurant_id=rid,
                        item_id=item.id,
                        transaction_type="RESERVATION_RELEASE",
                        stock_in=0.0,
                        stock_out=0.0,
                        previous_balance=float(item.current_stock or 0.0),
                        new_balance=float(item.current_stock or 0.0),
                        cost_paise=0,
                        reference_type="ORDER",
                        reference_id=str(order.id),
                        notes=f"Released reservation for cancelled Order #{order.order_number}",
                        performed_by_id=user_id,
                    )
                )

        return {"reversed": bool(existing_consumptions and not already_reversed)}

    stage_target = STAGE_RANK.get(settings.deduction_stage or "PREPARING", 2)
    current_rank = STAGE_RANK.get(new_status, 0)

    # Optional stock reservation before deduction stage
    if settings.stock_reservation_enabled and current_rank < stage_target and new_status in ("NEW", "CONFIRMED", "ACCEPTED"):
        existing_res = db.query(StockReservation).filter(StockReservation.order_id == order.id).first()
        if not existing_res:
            req_map, _ = _compute_order_ingredients(db, order, user_id)
            for item_id, qty in req_map.items():
                item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
                if not item:
                    continue
                db.add(
                    StockReservation(
                        restaurant_id=rid,
                        order_id=order.id,
                        item_id=item_id,
                        quantity=round(qty, 4),
                        status="RESERVED",
                    )
                )
                db.add(
                    StockMovement(
                        restaurant_id=rid,
                        item_id=item_id,
                        transaction_type="RESERVATION",
                        stock_in=0.0,
                        stock_out=0.0,
                        previous_balance=float(item.current_stock or 0.0),
                        new_balance=float(item.current_stock or 0.0),
                        cost_paise=0,
                        reference_type="ORDER",
                        reference_id=str(order.id),
                        notes=f"Reserved {round(qty, 3)} for Order #{order.order_number}",
                        performed_by_id=user_id,
                    )
                )
        return {"reserved": True}

    # Deduction stage reached: ensure idempotency (never deduct twice!)
    if current_rank >= stage_target:
        already_deducted = (
            db.query(StockMovement)
            .filter(
                StockMovement.restaurant_id == rid,
                StockMovement.reference_type == "ORDER",
                StockMovement.reference_id == str(order.id),
                StockMovement.transaction_type == "ORDER_CONSUMPTION",
            )
            .first()
        )
        if already_deducted:
            return {"deducted": False, "reason": "already_deducted"}

        req_map, missing = _compute_order_ingredients(db, order, user_id)
        for item_id, qty in req_map.items():
            item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
            if not item:
                continue
            unit_cost = int(item.average_cost_paise or item.purchase_price_paise or 0)
            total_cost = int(round(qty * unit_cost))
            record_stock_change(
                db,
                rid,
                item,
                delta_base=-round(qty, 4),
                tx_type="ORDER_CONSUMPTION",
                cost_paise=total_cost,
                ref_type="ORDER",
                ref_id=str(order.id),
                user_id=user_id,
                notes=f"Auto-deducted for Order #{order.order_number} ({new_status})",
                clamp_if_negative_disallowed=True,
            )

        # Mark reservations consumed
        for r in db.query(StockReservation).filter(StockReservation.order_id == order.id, StockReservation.status == "RESERVED").all():
            r.status = "CONSUMED"

        return {"deducted": True, "items_count": len(req_map), "missing_recipes": missing}

    return {"deducted": False}
