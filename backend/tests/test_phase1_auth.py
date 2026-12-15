from fastapi.testclient import TestClient
from app.core.database import Base
from app.main import app


def test_all_19_tables_registered():
    expected_tables = {
        "users",
        "roles",
        "staff",
        "customers",
        "customer_addresses",
        "categories",
        "products",
        "orders",
        "order_items",
        "payments",
        "delivery_zones",
        "delivery_assignments",
        "order_status_history",
        "inventory_items",
        "restaurant_settings",
        "business_hours",
        "whatsapp_integrations",
        "whatsapp_messages",
        "audit_logs",
    }
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))


def test_health_and_auth_rbac():
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "healthy"

        # Invalid login
        bad = client.post("/api/auth/login", json={"username": "owner", "password": "wrong"})
        assert bad.status_code == 401

        # Owner login
        owner_res = client.post("/api/auth/login", json={"username": "owner", "password": "Admin@123"})
        assert owner_res.status_code == 200
        owner_data = owner_res.json()
        assert owner_data["user"]["role"]["name"] == "OWNER"
        owner_token = owner_data["access_token"]

        # Staff login (brother1)
        staff_res = client.post("/api/auth/login", json={"username": "brother1", "password": "Staff@123"})
        assert staff_res.status_code == 200
        staff_data = staff_res.json()
        assert staff_data["user"]["role"]["name"] == "STAFF"
        staff_token = staff_data["access_token"]

        # /me endpoint
        me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {staff_token}"})
        assert me_res.status_code == 200
        assert me_res.json()["username"] == "brother1"

        # RBAC check: owner allowed, staff forbidden
        assert (
            client.get("/api/auth/owner-check", headers={"Authorization": f"Bearer {owner_token}"}).status_code
            == 200
        )
        assert (
            client.get("/api/auth/owner-check", headers={"Authorization": f"Bearer {staff_token}"}).status_code
            == 403
        )
