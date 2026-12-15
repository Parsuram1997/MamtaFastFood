from fastapi.testclient import TestClient
from app.main import app


def test_whatsapp_integration_never_exposes_key_and_settings_update():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]

        # Update integration
        upd = client.put(
            "/api/whatsapp/integration",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"api_key": "secret_aisensy_key", "business_whatsapp_number": "919876543210"},
        )
        assert upd.status_code == 200
        data = upd.json()
        assert data["has_api_key"] is True
        assert "secret_aisensy_key" not in str(data)

        # Settings update
        s_upd = client.put(
            "/api/settings",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"is_open": True, "estimated_prep_minutes": 25},
        )
        assert s_upd.status_code == 200
        assert s_upd.json()["estimated_prep_minutes"] == 25
