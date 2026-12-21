from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_DATA_DIR = Path("/data")
_HAS_VOLUME = _DEFAULT_DATA_DIR.exists() and _DEFAULT_DATA_DIR.is_dir()


class Settings(BaseSettings):
    APP_NAME: str = "Mamta Fast Food Center"
    APP_ENV: str = "development"
    DEBUG: bool = True
    DATABASE_URL: str = "sqlite:////data/mamta_fast_food.db" if _HAS_VOLUME else "sqlite:///./mamta_fast_food.db"
    UPLOAD_DIR: str = "/data/uploads" if _HAS_VOLUME else "uploads"
    SECRET_KEY: str = "change-me-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
