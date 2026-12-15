from fastapi.testclient import TestClient
from app.main import app


def test_customer_dashboard_classification_and_edit():
    with TestClient(app) as client:
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        dash = client.get(
            "/api/customers/dashboard", headers={"Authorization": f"Bearer {staff_token}"}
        )
        assert dash.status_code == 200
        d = dash.json()
        assert "total_customers" in d
        assert "repeat_customers" in d
        assert "total_customer_sales_paise" in d

        custs = client.get(
            "/api/customers?sort=highest_spending",
            headers={"Authorization": f"Bearer {staff_token}"},
        ).json()
        assert len(custs) >= 1
        cid = custs[0]["id"]

        prof = client.get(
            f"/api/customers/{cid}", headers={"Authorization": f"Bearer {staff_token}"}
        )
        assert prof.status_code == 200
        assert "average_order_value_paise" in prof.json()
        assert "orders" in prof.json()

        upd = client.put(
            f"/api/customers/{cid}",
            headers={"Authorization": f"Bearer {staff_token}"},
            json={"notes": "VIP regular customer", "address": "New Market Road"},
        )
        assert upd.status_code == 200
        assert upd.json()["notes"] == "VIP regular customer"
