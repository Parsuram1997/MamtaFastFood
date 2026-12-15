import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_half_full_variants_and_aisensy_order_snapshot():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]

        cats = client.get(
            "/api/menu/categories", headers={"Authorization": f"Bearer {owner_token}"}
        ).json()
        cat_id = cats[0]["id"]

        # Validation: 0 enabled variants must fail
        bad = client.post(
            "/api/menu/products",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "category_id": cat_id,
                "name": "Invalid Item",
                "serving_type": "HALF_FULL",
                "variants": [{"variant_name": "Half Plate", "price_paise": 9000, "is_enabled": False}],
            },
        )
        assert bad.status_code == 400

        # Create Half/Full Plate product
        created = client.post(
            "/api/menu/products",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "category_id": cat_id,
                "name": "Special Chicken Pakoda",
                "food_type": "NON_VEG",
                "serving_type": "HALF_FULL",
                "preparation_time": 18,
                "short_description": "Crispy boneless pakoda",
                "detailed_description": "Served with mint chutney and onion rings",
                "variants": [
                    {"variant_name": "Half Plate", "price_paise": 9000, "is_enabled": True},
                    {"variant_name": "Full Plate", "price_paise": 17000, "is_enabled": True},
                ],
            },
        )
        assert created.status_code == 201
        prod = created.json()
        assert len(prod["variants"]) == 2
        half_v = next(v for v in prod["variants"] if v["variant_name"] == "Half Plate")

        # AiSensy catalog exposes variants
        catalog = client.get("/api/menu/aisensy-catalog").json()
        cat_prod = next(p for p in catalog["products"] if p["id"] == prod["id"])
        assert len(cat_prod["variants"]) == 2

        # Place WhatsApp order for Half Plate x 2 = ₹180 (18000 paise)
        order_res = client.post(
            "/api/webhooks/aisensy/order",
            json={
                "event_id": f"evt_{uuid.uuid4().hex[:8]}",
                "customer_name": "Rohan",
                "whatsapp_number": "919876599999",
                "fulfillment_type": "PICKUP",
                "payment_method": "CASH",
                "items": [{"product_id": prod["id"], "variant_id": half_v["id"], "quantity": 2}],
            },
        )
        assert order_res.status_code == 201
        order = order_res.json()
        assert order["subtotal_paise"] == 18000
        assert order["items"][0]["variant_name"] == "Half Plate"
        assert order["items"][0]["unit_price_paise"] == 9000

        # Update menu price later -> historical order snapshot must NOT change
        client.put(
            f"/api/menu/products/{prod['id']}",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "variants": [
                    {"variant_name": "Half Plate", "price_paise": 11000, "is_enabled": True},
                    {"variant_name": "Full Plate", "price_paise": 20000, "is_enabled": True},
                ]
            },
        )
        orders_list = client.get(
            "/api/orders", headers={"Authorization": f"Bearer {owner_token}"}
        ).json()
        saved_order = next(o for o in orders_list if o["id"] == order["id"])
        assert saved_order["items"][0]["unit_price_paise"] == 9000

        # Product with existing orders cannot be deleted (400)
        del_res = client.delete(
            f"/api/menu/products/{prod['id']}", headers={"Authorization": f"Bearer {owner_token}"}
        )
        assert del_res.status_code == 400
