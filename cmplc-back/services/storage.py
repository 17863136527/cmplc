import uuid
import re
from pathlib import Path

from core.config import settings


def validate_object_key(key: str) -> str:
    if not isinstance(key, str) or not re.fullmatch(r"objects/[0-9a-f]{32}(?:\.[^/\\:\x00-\x1f\x7f]{1,15})?", key):
        raise ValueError("非法附件键。")
    return key


class Storage:
    def __init__(self):
        self._client = None

    def _use_minio(self) -> bool:
        return bool(str(settings.MINIO_ENDPOINT or "").strip())

    def validate_key(self, key: str) -> str:
        validate_object_key(key)
        if not self._use_minio():
            self._local_path(key)
        return key

    def _local_path(self, key: str) -> Path:
        validate_object_key(key)
        root = Path(settings.LOCAL_STORAGE_DIR).resolve()
        try:
            path = (root / key).resolve()
        except (OSError, RuntimeError) as error:
            raise ValueError("附件路径无法安全解析。") from error
        if not path.is_relative_to(root):
            raise ValueError("附件路径超出存储目录。")
        return path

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
        if re.search(r"[/\\:\x00-\x1f\x7f]", suffix):
            suffix = ""
        key = f"objects/{uuid.uuid4().hex}{suffix}"
        self.validate_key(key)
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
        destination = self._local_path(key)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        return key

    def get(self, key: str) -> bytes:
        self.validate_key(key)
        if self._use_minio():
            from minio.error import S3Error

            try:
                response = self._minio().get_object(settings.MINIO_BUCKET_NAME, key)
            except S3Error as error:
                if error.code in {"NoSuchKey", "NoSuchObject"}:
                    raise FileNotFoundError(key) from error
                raise
            try:
                return response.read()
            finally:
                response.close()
                response.release_conn()
        path = self._local_path(key)
        if not path.is_file():
            raise FileNotFoundError(key)
        return path.read_bytes()

    def delete(self, key: str) -> None:
        if not key:
            return
        self.validate_key(key)
        if self._use_minio():
            try:
                self._minio().remove_object(settings.MINIO_BUCKET_NAME, key)
            except Exception:
                return
            return
        path = self._local_path(key)
        if path.is_file():
            path.unlink()


storage = Storage()
