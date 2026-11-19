import os

from pydantic import Field, ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _normalize_pem_content(content: str) -> str:
    return (
        content.replace("\ufeff", "")
        .replace("\\r\\n", "\n")
        .replace("\\n", "\n")
        .replace("\r\n", "\n")
        .strip()
    )


def _load_jwt_public_key(configured_path: str = "") -> str:
    possible_paths = [
        path
        for path in [
            configured_path,
            os.path.join(os.path.dirname(os.path.dirname(__file__)), "jwt_public.key"),
            os.path.join(os.getcwd(), "jwt_public.key"),
            "jwt_public.key",
        ]
        if path
    ]
    for path in possible_paths:
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as handle:
                content = _normalize_pem_content(handle.read())
            if content.startswith("-----BEGIN PUBLIC KEY-----") and content.endswith("-----END PUBLIC KEY-----"):
                return content
            raise RuntimeError(f"JWT 公钥格式无效: {path}")
    return ""


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "CmplcBack"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api"
    JWT_ALGORITHM: str = "RS256"
    JWT_PUBLIC_KEY_FILE: str = "jwt_public.key"
    JWT_PUBLIC_KEY: str = Field(default="", validate_default=True)

    BASE_URL: str = ""
    USER_BASE_URL: str = ""
    USER_API_PREFIX: str = "/User/api/user"
    USER_CACHE_TTL_SECONDS: int = 60
    USER_SERVICE_TOKEN: str = ""

    DATABASE_URL: str = "sqlite+aiosqlite:///./cmplc.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    MINIO_ENDPOINT: str = ""
    MINIO_ACCESS_KEY: str = "minioadmin"
    MINIO_SECRET_KEY: str = "minioadmin"
    MINIO_BUCKET_NAME: str = "cmplc"
    MINIO_SECURE: bool = False
    LOCAL_STORAGE_DIR: str = "./storage"

    PACKAGE_MAX_UPLOAD_BYTES: int = Field(default=100 * 1024 * 1024, gt=0)
    PACKAGE_MAX_MANIFEST_BYTES: int = Field(default=2 * 1024 * 1024, gt=0)
    PACKAGE_MAX_ENTRIES: int = Field(default=1000, gt=0)
    PACKAGE_MAX_ENTRY_BYTES: int = Field(default=64 * 1024 * 1024, gt=0)
    PACKAGE_MAX_EXPANDED_BYTES: int = Field(default=256 * 1024 * 1024, gt=0)

    CORS_ORIGINS: str = "http://localhost:5177,http://127.0.0.1:5177"
    DEV_BYPASS_AUTH: bool = False
    DEV_BYPASS_ROLE: str = "admin"

    @field_validator("JWT_PUBLIC_KEY", mode="before")
    @classmethod
    def resolve_jwt_public_key(cls, value: str, info: ValidationInfo) -> str:
        if isinstance(value, str) and value.strip():
            normalized = _normalize_pem_content(value)
            if normalized.startswith("-----BEGIN PUBLIC KEY-----") and normalized.endswith("-----END PUBLIC KEY-----"):
                return normalized
        key_file = ""
        if info.data and "JWT_PUBLIC_KEY_FILE" in info.data:
            key_file = str(info.data["JWT_PUBLIC_KEY_FILE"] or "")
        return _load_jwt_public_key(key_file)


settings = Settings()
