import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Raysonic Safety API"
    SECRET_KEY: str = os.getenv("SECRET_KEY", "change-me-in-production-use-strong-secret")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    DATABASE_URL: str = "sqlite:///./instance/user_data.db"
    CORS_ORIGINS: str = "*"

    MODEL_PATH: str = "best8m275.onnx"
    # onnxruntime CPU threads (0 = automatic, 1 = best on hosts with a fraction of a CPU)
    ORT_THREADS: int = 0
    CONFIDENCE_THRESHOLD: float = 0.55
    DETECTION_SAVE_INTERVAL_SEC: int = 5
    # Serve the /ws/detect WebSocket. Turn off on hosts without WebSockets (AWS Lambda);
    # the frontend then streams frames to POST /api/detect?track=true instead.
    ENABLE_WEBSOCKET: bool = True

    GEMINI_API_KEY: str = ""
    GEMINI_TEXT_MODEL: str = "gemini-3.5-flash-lite"
    POLLINATIONS_API_KEY: str = ""

    @property
    def sqlalchemy_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql://", 1)
        return url

    @property
    def cors_origins_list(self) -> list[str]:
        if self.CORS_ORIGINS.strip() == "*":
            return ["*"]
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
