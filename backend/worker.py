"""Background Worker entry point for Railway Worker service.

Runs periodic SaaS maintenance tasks:
- Trial expiry -> Grace period -> Suspended transitions (never deletes tenant data)
- Keeps running cleanly with graceful shutdown
"""
import signal
import time
from datetime import datetime, timezone

from app.core.database import SessionLocal
from app.models.saas import Tenant

_running = True


def _stop_handler(signum, frame):
    global _running
    _running = False


signal.signal(signal.SIGTERM, _stop_handler)
signal.signal(signal.SIGINT, _stop_handler)


def run_once() -> dict[str, int]:
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    grace_count = 0
    suspended_count = 0
    try:
        for tenant in db.query(Tenant).filter(Tenant.status.in_(["TRIAL", "GRACE_PERIOD"])).all():
            trial_end = tenant.trial_ends_at
            if trial_end and trial_end.tzinfo is None:
                trial_end = trial_end.replace(tzinfo=timezone.utc)
            grace_end = tenant.grace_ends_at
            if grace_end and grace_end.tzinfo is None:
                grace_end = grace_end.replace(tzinfo=timezone.utc)

            if tenant.status == "TRIAL" and trial_end and trial_end < now:
                if grace_end and grace_end > now:
                    tenant.status = "GRACE_PERIOD"
                    grace_count += 1
                else:
                    tenant.status = "SUSPENDED"
                    tenant.suspended_at = now
                    tenant.suspension_reason = "Trial expired"
                    suspended_count += 1
            elif tenant.status == "GRACE_PERIOD" and grace_end and grace_end < now:
                tenant.status = "SUSPENDED"
                tenant.suspended_at = now
                tenant.suspension_reason = "Grace period expired"
                suspended_count += 1
        db.commit()
    finally:
        db.close()
    return {"moved_to_grace": grace_count, "moved_to_suspended": suspended_count}


if __name__ == "__main__":
    print("[worker] SaaS background worker started")
    while _running:
        res = run_once()
        if res["moved_to_grace"] or res["moved_to_suspended"]:
            print(f"[worker] Lifecycle tick: {res}")
        for _ in range(60):
            if not _running:
                break
            time.sleep(1)
    print("[worker] Stopped gracefully")
