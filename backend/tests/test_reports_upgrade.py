from fastapi.testclient import TestClient
from app.main import app


def test_reports_overview_and_expenses_profit():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]

        # Create expense
        exp = client.post(
            "/api/reports/expenses",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "category": "Chicken Purchase",
                "description": "5kg fresh chicken",
                "amount_paise": 120000,
                "payment_method": "CASH",
            },
        )
        assert exp.status_code == 201
        exp_id = exp.json()["id"]

        ov = client.get(
            "/api/reports/overview?range=this_month",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert ov.status_code == 200
        d = ov.json()
        assert d["summary"]["total_expenses_paise"] >= 120000
        assert d["profit"]["ingredient_costs_paise"] >= 120000

        assert (
            client.delete(
                f"/api/reports/expenses/{exp_id}",
                headers={"Authorization": f"Bearer {owner_token}"},
            ).status_code
            == 204
        )
