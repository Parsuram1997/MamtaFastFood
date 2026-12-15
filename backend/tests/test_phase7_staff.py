import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_staff_management_rbac_and_lifecycle():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        # Staff cannot access /api/staff
        assert (
            client.get("/api/staff", headers={"Authorization": f"Bearer {staff_token}"}).status_code
            == 403
        )

        # Owner lists seeded brothers + owner
        staff_list = client.get(
            "/api/staff", headers={"Authorization": f"Bearer {owner_token}"}
        ).json()
        usernames = {u["username"] for u in staff_list}
        assert {"owner", "brother1", "brother2"}.issubset(usernames)

        # Owner creates new staff, resets password, and deactivates
        uname = f"helper_{uuid.uuid4().hex[:5]}"
        created = client.post(
            "/api/staff",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "username": uname,
                "full_name": "Kitchen Helper",
                "password": "Password123",
                "role_name": "STAFF",
                "employee_code": f"EMP-{uuid.uuid4().hex[:4].upper()}",
            },
        )
        assert created.status_code == 201
        uid = created.json()["id"]

        reset = client.patch(
            f"/api/staff/{uid}/reset-password",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"new_password": "NewPassword123"},
        )
        assert reset.status_code == 200

        deact = client.put(
            f"/api/staff/{uid}",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"is_active": False},
        )
        assert deact.status_code == 200
        assert deact.json()["is_active"] is False
