import uuid
from fastapi.testclient import TestClient
from app.main import app


def test_delivery_upgrade_zones_staff_workflow_and_reports():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]

        # 1. Create delivery zone
        z_res = client.post(
            "/api/delivery/zones",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"name": f"Zone_{uuid.uuid4().hex[:5]}", "delivery_charge_paise": 2500, "estimated_minutes": 25},
        )
        assert z_res.status_code == 201
        zone_id = z_res.json()["id"]

        # 2. Create delivery boy
        uname = f"dboy_{uuid.uuid4().hex[:5]}"
        ds_res = client.post(
            "/api/delivery/staff",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"name": "Ramesh Boy", "mobile_number": "9876543219", "username": uname, "password": "Password123"},
        )
        assert ds_res.status_code == 201
        ds_id = ds_res.json()["id"]
        assert "password" not in ds_res.json()

        # 3. Create order via webhook
        prods = client.get("/api/menu/products", headers={"Authorization": f"Bearer {owner_token}"}).json()
        order = client.post(
            "/api/webhooks/aisensy/order",
            json={
                "event_id": f"evt_{uuid.uuid4().hex[:8]}",
                "customer_name": "Sita",
                "whatsapp_number": "919876500099",
                "fulfillment_type": "DELIVERY",
                "delivery_address": "MG Road",
                "payment_method": "CASH",
                "items": [{"product_id": prods[0]["id"], "quantity": 1}],
            },
        ).json()

        # 4. Assign delivery boy & zone
        assign = client.post(
            "/api/delivery/assignments",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"order_id": order["id"], "delivery_staff_id": ds_id, "zone_id": zone_id},
        )
        assert assign.status_code == 200
        a_id = assign.json()["id"]
        assert assign.json()["status"] == "ASSIGNED"

        # 5. Zone referenced by assignment cannot be deleted
        del_z = client.delete(
            f"/api/delivery/zones/{zone_id}", headers={"Authorization": f"Bearer {owner_token}"}
        )
        assert del_z.status_code == 400

        # 6. Invalid status transition rejected
        bad_st = client.patch(
            f"/api/delivery/assignments/{a_id}/status",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"status": "DELIVERED"},
        )
        assert bad_st.status_code == 400

        # 7. Valid workflow by delivery boy
        boy_token = client.post(
            "/api/auth/login", json={"username": uname, "password": "Password123"}
        ).json()["access_token"]
        for st in ["ACCEPTED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"]:
            ok = client.patch(
                f"/api/delivery/assignments/{a_id}/status",
                headers={"Authorization": f"Bearer {boy_token}"},
                json={"status": st},
            )
            assert ok.status_code == 200

        # 8. Reports
        rep = client.get("/api/delivery/reports", headers={"Authorization": f"Bearer {owner_token}"})
        assert rep.status_code == 200
        assert rep.json()["completed_deliveries"] >= 1
