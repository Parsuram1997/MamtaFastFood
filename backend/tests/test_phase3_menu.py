from fastapi.testclient import TestClient
from app.main import app


def test_menu_seed_crud_and_aisensy_catalog():
    with TestClient(app) as client:
        owner_token = client.post(
            "/api/auth/login", json={"username": "owner", "password": "Admin@123"}
        ).json()["access_token"]
        staff_token = client.post(
            "/api/auth/login", json={"username": "brother1", "password": "Staff@123"}
        ).json()["access_token"]

        # Seeded categories & products
        cats = client.get(
            "/api/menu/categories", headers={"Authorization": f"Bearer {owner_token}"}
        ).json()
        assert {c["name"] for c in cats}.issuperset({"Egg Items", "Chicken Items", "Special Items"})

        prods = client.get(
            "/api/menu/products", headers={"Authorization": f"Bearer {staff_token}"}
        ).json()
        assert {p["name"] for p in prods}.issuperset(
            {"Egg Roll", "Chicken Roll", "Boiled Egg", "Egg Pouch", "Chicken Pakoda", "Chilli Chicken"}
        )

        # Staff cannot create product (403)
        cat_id = cats[0]["id"]
        forbidden = client.post(
            "/api/menu/products",
            headers={"Authorization": f"Bearer {staff_token}"},
            json={"category_id": cat_id, "name": "Test Item", "price_paise": 5000},
        )
        assert forbidden.status_code == 403

        # Owner creates, updates, and deletes product
        created = client.post(
            "/api/menu/products",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"category_id": cat_id, "name": "Double Egg Roll", "price_paise": 7000},
        )
        assert created.status_code == 201
        pid = created.json()["id"]

        updated = client.put(
            f"/api/menu/products/{pid}",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"in_stock": False, "price_paise": 7500},
        )
        assert updated.status_code == 200
        assert updated.json()["in_stock"] is False

        # AiSensy catalog excludes out-of-stock items
        catalog = client.get("/api/menu/aisensy-catalog").json()
        assert all(p["id"] != pid for p in catalog["products"])

        deleted = client.delete(
            f"/api/menu/products/{pid}", headers={"Authorization": f"Bearer {owner_token}"}
        )
        assert deleted.status_code == 204
