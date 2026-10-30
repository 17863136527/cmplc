import uuid
from pathlib import Path

from core.config import settings


class Storage:
    def __init__(self):
        self._client = None

    def _use_minio(self) -> bool:
        return bool(str(settings.MINIO_ENDPOINT or "").strip())

    def _minio(self):
        if self._client is None:
            from minio import Minio

            self._client = Minio(
                settings.MINIO_ENDPOINT,
                access_key=settings.MINIO_ACCESS_KEY,
                secret_key=settings.MINIO_SECRET_KEY,
                secure=settings.MINIO_SECURE,
            )
        return self._client

    def ensure_ready(self) -> None:
        if not self._use_minio():
            Path(settings.LOCAL_STORAGE_DIR).mkdir(parents=True, exist_ok=True)
            return
        client = self._minio()
        if not client.bucket_exists(settings.MINIO_BUCKET_NAME):
            client.make_bucket(settings.MINIO_BUCKET_NAME)

    def put(self, filename: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        self.ensure_ready()
        suffix = Path(filename or "file").suffix.lower()[:16]
        key = f"objects/{uuid.uuid4().hex}{suffix}"
        if self._use_minio():
            from io import BytesIO

            self._minio().put_object(
                settings.MINIO_BUCKET_NAME,
                key,
                BytesIO(data),
                length=len(data),
                content_type=content_type or "application/octet-stream",
            )
            return key
        destination = Path(settings.LOCAL_STORAGE_DIR) / key
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        return key

    def get(self, key: str) -> bytes:
        if not key or ".." in key or key.startswith("/"):
            raise FileNotFoundError(key)
        if self._use_minio():
            response = self._minio().get_object(settings.MINIO_BUCKET_NAME, key)
            try:
                return response.read()
            finally:
                response.close()
                response.release_conn()
        path = Path(settings.LOCAL_STORAGE_DIR) / key
        if not path.is_file():
            raise FileNotFoundError(key)
        return path.read_bytes()

    def delete(self, key: str) -> None:
        if not key:
            return
        if self._use_minio():
            try:
                self._minio().remove_object(settings.MINIO_BUCKET_NAME, key)
            except Exception:
                return
            return
        path = Path(settings.LOCAL_STORAGE_DIR) / key
        if path.is_file():
            path.unlink()


storage = Storage()
