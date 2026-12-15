from fastapi.testclient import TestClient
from app.main import app


def test_reports_summary_and_csv_export():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        # Staff cannot access reports
        assert (
            client.get("/api/reports/summary", headers={"Authorization": f"Bearer {staff_token}"}).status_code
            == 403
        )

        res = client.get("/api/reports/summary", headers={"Authorization": f"Bearer {owner_token}"})
        assert res.status_code == 200
        data = res.json()
        assert "total_orders" in data
        assert "total_sales_paise" in data
        assert "product_sales" in data
        assert "payment_sales" in data

        csv_res = client.get(
            "/api/reports/export/csv", headers={"Authorization": f"Bearer {owner_token}"}
        )
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.headers["content-type"]
        assert "Order ID,Date,Customer" in csv_res.text
