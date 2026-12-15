from fastapi.testclient import TestClient
from app.main import app


def test_advanced_business_settings_persistence_and_rbac():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        # Staff can read settings, cannot update
        assert (
            client.get("/api/settings", headers={"Authorization": f"Bearer {staff_token}"}).status_code
            == 200
        )
        assert (
            client.put(
                "/api/settings",
                headers={"Authorization": f"Bearer {staff_token}"},
                json={"city": "Kolkata"},
            ).status_code
            == 403
        )

        # Owner updates multiple sections
        upd = client.put(
            "/api/settings",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "city": "Kolkata",
                "upi_id": "mamta@upi",
                "order_acceptance_mode": "MANUAL",
                "tax_enabled": True,
                "tax_rate_percent": 5,
                "notify_preferences": {"new_order": True, "order_delivered": False},
            },
        )
        assert upd.status_code == 200
        data = upd.json()
        assert data["city"] == "Kolkata"
        assert data["upi_id"] == "mamta@upi"
        assert data["tax_enabled"] is True
        assert data["tax_rate_percent"] == 5
        assert data["notify_preferences"]["order_delivered"] is False
        assert len(data["business_hours"]) == 7
