import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_upi_requires_reference_and_delivery_zones():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]

        prods = client.get(
            "/api/menu/products", headers={"Authorization": f"Bearer {owner_token}"}
        ).json()
        item = prods[0]

        # Create UPI order via webhook
        order = client.post(
            "/api/webhooks/aisensy/order",
            json={
                "event_id": f"evt_{uuid.uuid4().hex[:8]}",
                "customer_name": "Priya",
                "whatsapp_number": "919876500002",
                "fulfillment_type": "DELIVERY",
                "delivery_address": "Sector 5",
                "payment_method": "UPI",
                "items": [{"product_id": item["id"], "quantity": 1}],
            },
        ).json()

        payments = client.get(
            "/api/payments", headers={"Authorization": f"Bearer {owner_token}"}
        ).json()
        upi_pay = next(p for p in payments if p["order_id"] == order["id"])

        # Cannot mark UPI PAID without transaction_reference
        bad = client.patch(
            f"/api/payments/{upi_pay['id']}",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"status": "PAID"},
        )
        assert bad.status_code == 400

        # With transaction_reference, succeeds
        good = client.patch(
            f"/api/payments/{upi_pay['id']}",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"status": "PAID", "transaction_reference": "UPI123456789"},
        )
        assert good.status_code == 200
        assert good.json()["status"] == "PAID"

        # Delivery assignment
        assign = client.post(
            "/api/delivery/assignments",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"order_id": order["id"], "status": "DELIVERED"},
        )
        assert assign.status_code == 200
        assert assign.json()["status"] == "DELIVERED"
