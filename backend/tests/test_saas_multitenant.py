from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.seed import ensure_schema_upgrades, seed_initial_data
from app.main import app
from app.models.saas import Tenant


def _make_isolated_client(tmp_path):
    db_file = tmp_path / "saas_test.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    ensure_schema_upgrades(db)
    seed_initial_data(db)
    db.close()

    def override_get_db():
        s = TestingSessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app), TestingSessionLocal


def test_multitenant_saas_end_to_end(tmp_path):
    client, SessionLocal = _make_isolated_client(tmp_path)
    try:
        # 1. Existing Mama's Fastfood login works as Tenant #1
        mamta_login = client.post("/api/auth/login", json={"username": "owner", "password": "Admin@123"})
        assert mamta_login.status_code == 200
        assert mamta_login.json()["user"]["restaurant_id"] == 1

        # 2. Reserved subdomain rejected, valid subdomain available
        res_reserved = client.get("/api/saas/check-subdomain?slug=admin")
        assert res_reserved.status_code == 400
        res_ok = client.get("/api/saas/check-subdomain?slug=spice-garden")
        assert res_ok.status_code == 200
        assert res_ok.json()["available"] is True

        # 3. Self-service Restaurant A registration (15-day trial)
        reg_a = client.post(
            "/api/saas/register",
            json={
                "restaurant_name": "Spice Garden",
                "subdomain": "spice-garden",
                "owner_name": "Aarav",
                "owner_phone": "9876543210",
                "owner_email": "aarav@spicegarden.in",
            },
        )
        assert reg_a.status_code == 200
        data_a = reg_a.json()
        token_a = data_a["access_token"]
        tenant_a_id = data_a["tenant"]["id"]
        assert data_a["tenant"]["status"] == "TRIAL"

        # 4. Super Admin Mobile OTP login & create Restaurant B
        otp_req = client.post(
            "/api/auth/otp/request",
            json={"phone": settings.SUPER_ADMIN_PHONE, "purpose": "PLATFORM_LOGIN"},
        )
        assert otp_req.status_code == 200
        dev_otp = otp_req.json()["dev_otp"]

        otp_ver = client.post(
            "/api/auth/otp/verify",
            json={"phone": settings.SUPER_ADMIN_PHONE, "otp": dev_otp, "purpose": "PLATFORM_LOGIN"},
        )
        assert otp_ver.status_code == 200
        sa_token = otp_ver.json()["access_token"]

        reg_b = client.post(
            "/api/platform/tenants",
            headers={"Authorization": f"Bearer {sa_token}"},
            json={
                "restaurant_name": "Royal Biryani",
                "subdomain": "royal-biryani",
                "owner_name": "Vikram",
                "owner_phone": "9123456780",
            },
        )
        assert reg_b.status_code == 200
        tenant_b_id = reg_b.json()["id"]

        # 5. Tenant A isolation: cannot spoof X-Tenant-ID to Tenant B
        spoof = client.get(
            "/api/settings",
            headers={"Authorization": f"Bearer {token_a}", "X-Tenant-ID": str(tenant_b_id)},
        )
        assert spoof.status_code == 403

        # Tenant A updates its own settings without affecting Tenant #1
        upd_a = client.put(
            "/api/settings",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"restaurant_name": "Spice Garden Express"},
        )
        assert upd_a.status_code == 200
        assert upd_a.json()["restaurant_name"] == "Spice Garden Express"

        mamta_settings = client.get(
            "/api/settings",
            headers={"Authorization": f"Bearer {mamta_login.json()['access_token']}"},
        )
        assert mamta_settings.status_code == 200
        assert mamta_settings.json()["restaurant_name"] != "Spice Garden Express"

        # 6. Subdomain resolution
        res_main = client.get("/api/saas/resolve?host=yourdomain.in")
        assert res_main.json()["mode"] == "MAIN"
        res_admin = client.get("/api/saas/resolve?host=admin.yourdomain.in")
        assert res_admin.json()["mode"] == "SUPER_ADMIN"
        res_ten = client.get("/api/saas/resolve?host=spice-garden.yourdomain.in")
        assert res_ten.json()["mode"] == "TENANT_PUBLIC"
        assert res_ten.json()["tenant"]["slug"] == "spice-garden"

        # 7. Subscription activation
        sub_res = client.post(
            "/api/saas/billing/subscribe",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"plan_code": "GROWTH", "billing_cycle": "MONTHLY"},
        )
        assert sub_res.status_code == 200
        assert sub_res.json()["status"] == "ACTIVE"

        # 8. Trial expiry -> Grace -> Suspension & Reactivation without data loss
        with SessionLocal() as s:
            tb = s.query(Tenant).filter(Tenant.id == tenant_b_id).first()
            tb.trial_ends_at = datetime.now(timezone.utc) - timedelta(days=2)
            tb.grace_ends_at = datetime.now(timezone.utc) - timedelta(days=1)
            s.commit()

        job_res = client.post(
            "/api/platform/jobs/run-trial-lifecycle",
            headers={"Authorization": f"Bearer {sa_token}"},
        )
        assert job_res.status_code == 200
        assert job_res.json()["moved_to_suspended"] == 1

        res_susp = client.get("/api/saas/resolve?host=royal-biryani.yourdomain.in")
        assert res_susp.json()["suspended"] is True

        react = client.post(
            f"/api/platform/tenants/{tenant_b_id}/activate",
            headers={"Authorization": f"Bearer {sa_token}"},
        )
        assert react.status_code == 200
        assert react.json()["status"] == "ACTIVE"
    finally:
        app.dependency_overrides.clear()
