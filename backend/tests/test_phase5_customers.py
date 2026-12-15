from fastapi.testclient import TestClient
from app.main import app


def test_customers_list_search_profile_and_update():
    with TestClient(app) as client:
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        res = client.get("/api/customers", headers={"Authorization": f"Bearer {staff_token}"})
        assert res.status_code == 200
        customers = res.json()
        assert len(customers) >= 1

        cid = customers[0]["id"]
        detail = client.get(
            f"/api/customers/{cid}", headers={"Authorization": f"Bearer {staff_token}"}
        )
        assert detail.status_code == 200
        assert "orders" in detail.json()

        upd = client.put(
            f"/api/customers/{cid}",
            headers={"Authorization": f"Bearer {staff_token}"},
            json={"name": "Amit Sharma Updated"},
        )
        assert upd.status_code == 200
        assert upd.json()["name"] == "Amit Sharma Updated"
