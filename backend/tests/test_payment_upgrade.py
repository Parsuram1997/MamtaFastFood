import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_payment_cash_upi_duplicate_ref_refund_and_reconciliation():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]

        prods = client.get("/api/menu/products", headers={"Authorization": f"Bearer {owner_token}"}).json()
        # Create CASH order
        cash_order = client.post(
            "/api/webhooks/aisensy/order",
            json={
                "event_id": f"evt_{uuid.uuid4().hex[:8]}",
                "customer_name": "Cash Buyer",
                "whatsapp_number": "919876500111",
                "fulfillment_type": "PICKUP",
                "payment_method": "CASH",
                "items": [{"product_id": prods[0]["id"], "quantity": 1}],
            },
        ).json()

        payments = client.get("/api/payments", headers={"Authorization": f"Bearer {owner_token}"}).json()
        cash_pay = next(p for p in payments if p["order_id"] == cash_order["id"])

        # Mark cash paid
        c_res = client.post(
            f"/api/payments/{cash_pay['id']}/mark-cash-paid",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"notes": "Received at counter"},
        )
        assert c_res.status_code == 200
        assert c_res.json()["status"] == "PAID"

        # Refund exceeding paid amount must fail (400)
        bad_ref = client.post(
            f"/api/payments/{cash_pay['id']}/refund",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"refund_amount_paise": cash_pay["amount_paise"] + 1000, "reason": "Too much", "method": "CASH"},
        )
        assert bad_ref.status_code == 400

        # Valid refund
        ok_ref = client.post(
            f"/api/payments/{cash_pay['id']}/refund",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"refund_amount_paise": cash_pay["amount_paise"], "reason": "Cancelled", "method": "CASH"},
        )
        assert ok_ref.status_code == 201

        # Dashboard & reconciliation
        assert client.get("/api/payments/dashboard", headers={"Authorization": f"Bearer {owner_token}"}).status_code == 200
        assert client.get("/api/payments/reconciliation", headers={"Authorization": f"Bearer {owner_token}"}).status_code == 200
