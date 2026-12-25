from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.auth import router as auth_router
from app.api.customers import router as customers_router
from app.api.dashboard import router as dashboard_router
from app.api.delivery import router as delivery_router
from app.api.finance import router as finance_router
from app.api.inventory import router as inventory_router
from app.api.menu import router as menu_router
from app.api.orders import router as orders_router
from app.api.payments import router as payments_router
from app.api.reports import router as reports_router
from app.api.saas import router as saas_router
from app.api.settings import router as settings_router
from app.api.staff import router as staff_router
from app.api.whatsapp import router as whatsapp_router
from app.api.public_store import router as public_store_router
from app.api.tables import router as tables_router
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.rls import enable_postgresql_rls
from app.core.seed import ensure_schema_upgrades, seed_initial_data
import app.models  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_schema_upgrades(db)
        seed_initial_data(db)
        ensure_schema_upgrades(db)
        enable_postgresql_rls(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description="WhatsApp Ordering & Restaurant Management System",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(customers_router)
app.include_router(dashboard_router)
app.include_router(menu_router)
app.include_router(inventory_router)
app.include_router(finance_router)
app.include_router(orders_router)
app.include_router(payments_router)
app.include_router(delivery_router)
app.include_router(staff_router)
app.include_router(settings_router)
app.include_router(whatsapp_router)
app.include_router(reports_router)
app.include_router(saas_router)
app.include_router(public_store_router)
app.include_router(tables_router)

Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")


@app.get("/api/health")
def health_check():
    return {"status": "healthy", "app": settings.APP_NAME}


STATIC_DIR = Path("static")
if STATIC_DIR.exists():
    if (STATIC_DIR / "assets").exists():
        app.mount("/assets", StaticFiles(directory=str(STATIC_DIR / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        file_path = STATIC_DIR / full_path
        if full_path and file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(STATIC_DIR / "index.html")
