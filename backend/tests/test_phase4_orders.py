import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_aisensy_webhook_duplicate_prevention_and_status_flow():
    with TestClient(app) as client:
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        prods = client.get(
            "/api/menu/products", headers={"Authorization": f"Bearer {staff_token}"}
        ).json()
        egg_roll = next(p for p in prods if p["name"] == "Egg Roll")

        event_id = f"evt_{uuid.uuid4().hex[:8]}"
        payload = {
            "event_id": event_id,
            "customer_name": "Amit Sharma",
            "whatsapp_number": "919876500001",
            "fulfillment_type": "DELIVERY",
            "delivery_address": "12 MG Road",
            "delivery_landmark": "Near Post Office",
            "payment_method": "CASH",
            "items": [{"product_id": egg_roll["id"], "quantity": 2}],
        }

        res = client.post("/api/webhooks/aisensy/order", json=payload)
        assert res.status_code == 201
        order = res.json()
        assert order["source"] == "WHATSAPP"
        assert order["status"] == "NEW"
        assert order["subtotal_paise"] == egg_roll["price_paise"] * 2
        assert order["grand_total_paise"] == order["subtotal_paise"] + order["delivery_charge_paise"]

        # Duplicate webhook event must be rejected
        dup = client.post("/api/webhooks/aisensy/order", json=payload)
        assert dup.status_code == 409

        # Staff updates status to ACCEPTED
        upd = client.patch(
            f"/api/orders/{order['id']}/status",
            headers={"Authorization": f"Bearer {staff_token}"},
            json={"status": "ACCEPTED", "notes": "Accepted by kitchen"},
        )
        assert upd.status_code == 200
        upd_data = upd.json()
        assert upd_data["status"] == "ACCEPTED"
        assert len(upd_data["status_history"]) >= 2
