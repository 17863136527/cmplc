import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

import pytest

TEST_WORKSPACE = tempfile.TemporaryDirectory(prefix="cmplc-repairs-")
ROOT = Path(TEST_WORKSPACE.name)
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{ROOT / 'test.db'}"
os.environ["DEBUG"] = "true"
os.environ["DEV_BYPASS_AUTH"] = "true"
os.environ["DEV_BYPASS_ROLE"] = "admin"
os.environ["MINIO_ENDPOINT"] = ""
os.environ["LOCAL_STORAGE_DIR"] = str(ROOT / "storage")


@pytest.fixture
def client(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient
    from core.config import settings
    from main import app

    database = ROOT / "test.db"
    if database.exists():
        with closing(sqlite3.connect(database)) as connection:
            for table in ("record_attachments", "annual_review_records", "certificate_links", "tire_pairings", "certificates", "regulations", "certificate_types", "attachments", "eac_category_tags", "platforms", "operation_logs"):
                connection.execute(f'DELETE FROM "{table}"')
            connection.commit()
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(tmp_path / "storage"))
    app.dependency_overrides.clear()
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


@pytest.fixture
def create_certificate(client):
    emark = next(item for item in client.get("/api/certificate-types").json() if item["kind"] == "emark")

    def create(number, category="零部件证书", **extra):
        payload = dict(name=number, number=number, type_id=emark["id"], category=category, business_type="拖拉机",
                       model_type="T", model_variant="V", component_type="轮胎",
                       tire_code="TEST", tire_ply_rating="8", file_path=None, file_name=None)
        payload.update(extra)
        response = client.post("/api/certificates", json=payload)
        assert response.status_code == 200, response.text
        return response.json()

    return create
