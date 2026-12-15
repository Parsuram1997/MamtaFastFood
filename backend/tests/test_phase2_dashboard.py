from fastapi.testclient import TestClient
from app.main import app


def test_dashboard_stats_requires_auth_and_returns_metrics():
    with TestClient(app) as client:
        assert client.get("/api/dashboard/stats").status_code == 401

        login_res = client.post("/api/auth/login", json={"username": "owner", "password": "Admin@123"})
        token = login_res.json()["access_token"]

        res = client.get("/api/dashboard/stats", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 200
        data = res.json()

        for key in [
            "today_total_orders",
            "today_total_sales_paise",
            "new_orders",
            "accepted_orders",
            "preparing_orders",
            "ready_orders",
            "out_for_delivery_orders",
            "completed_orders",
            "cancelled_orders",
            "pending_payments",
            "daily_sales",
            "weekly_sales",
            "monthly_sales",
            "recent_orders",
            "popular_items",
            "source_breakdown",
        ]:
            assert key in data

        assert len(data["daily_sales"]) == 7
        assert len(data["weekly_sales"]) == 4
        assert len(data["monthly_sales"]) == 6
