import base64
import csv
import io
import json
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock

import pytest
from minio.error import S3Error
from sqlalchemy import create_engine, insert

from core.config import settings
from core.migrations import get_sync_database_url
from models.entities import Regulation
from services.storage import storage


def test_pairing_is_single_row_and_csv_is_bidirectional(client, create_certificate):
    left, right = create_certificate("A"), create_certificate("B")
    response = client.put(f"/api/certificates/{left}/tire-pairing", json={"paired_tire_certificate_id": right})
    assert response.status_code == 200
    assert len(client.get("/api/tire-pairings").json()) == 1
    ledger = client.post("/api/exports/ledger", json={"ids": [left, right]})
    rows = list(csv.DictReader(io.StringIO(ledger.content.decode("utf-8-sig"))))
    assert [row["配对轮胎编号"] for row in rows] == ["B", "A"]


@pytest.mark.parametrize("switch_whole", [True, False])
def test_category_switch_clears_invalid_direction(client, create_certificate, switch_whole):
    whole = create_certificate("W", "整机证书")
    component = create_certificate("C")
    assert client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": [component]}).status_code == 200
    changing = whole if switch_whole else component
    payload = next(item for item in client.get("/api/certificates").json() if item["id"] == changing)
    payload["category"] = "零部件证书" if switch_whole else "整机证书"
    assert client.put(f"/api/certificates/{changing}", json=payload).status_code == 200
    assert client.get("/api/certificate-links").json() == []
    invalid = client.put(f"/api/certificates/{component}/links", json={"component_certificate_ids": [whole]})
    assert invalid.status_code == 400


def test_concurrent_pairing_writes_keep_endpoint_unique(client, create_certificate):
    left, middle, right = [create_certificate(number) for number in ("A", "B", "C")]
    def pair(ids):
        return client.put(f"/api/certificates/{ids[0]}/tire-pairing", json={"paired_tire_certificate_id": ids[1]}).status_code
    with ThreadPoolExecutor(max_workers=2) as executor:
        statuses = list(executor.map(pair, [(left, middle), (middle, right)]))
    assert statuses == [200, 200]
    pairs = client.get("/api/tire-pairings").json()
    endpoints = [value for pair in pairs for value in pair.values()]
    assert len(endpoints) == len(set(endpoints))


@pytest.mark.parametrize("key", ["../sentinel.txt", "C:\\app\\sentinel.txt", "\\sentinel.txt", "//host/share/file", "/etc/passwd", "objects/../sentinel.txt"])
def test_malicious_attachment_paths_are_rejected(client, tmp_path, key):
    sentinel = tmp_path / "sentinel.txt"
    sentinel.write_text("outside-storage", encoding="utf-8")
    response = client.get("/api/attachments/content", params={"file_path": key})
    assert response.status_code == 400
    response = client.post("/api/regulations", json={"title": "bad", "region": "EU", "category": "test", "file_path": key})
    assert response.status_code == 400
    assert client.get("/api/regulations").json() == []
    assert sentinel.read_text(encoding="utf-8") == "outside-storage"


def test_registered_upload_and_missing_reference_compatibility(client, create_certificate):
    unregistered = storage.put("not-registered.pdf", b"unregistered")
    assert client.get("/api/attachments/content", params={"file_path": unregistered}).status_code == 400
    uploaded = client.post("/api/attachments", files={"file": ("证书.pdf", b"attachment", "application/pdf")}).json()
    key = uploaded["file_path"]
    assert client.get("/api/attachments/content", params={"file_path": key}).content == b"attachment"
    certificate = create_certificate("ATT", file_path=key, file_name="证书.pdf")
    storage.delete(key)
    payload = next(item for item in client.get("/api/certificates").json() if item["id"] == certificate)
    payload["notes"] = "missing attachment still editable"
    assert client.put(f"/api/certificates/{certificate}", json=payload).status_code == 200
    assert client.get("/api/attachments/record", params={"kind": "certificate", "record_id": certificate}).status_code == 404
    assert client.delete(f"/api/certificates/{certificate}").status_code == 200


def test_deleting_an_unsafe_historical_reference_keeps_sentinel(client, tmp_path):
    sentinel = tmp_path / "sentinel.txt"
    sentinel.write_bytes(b"sentinel")
    engine = create_engine(get_sync_database_url())
    with engine.begin() as connection:
        result = connection.execute(insert(Regulation).values(title="unsafe legacy", region="EU", category="test", file_path="../sentinel.txt"))
        record_id = result.inserted_primary_key[0]
    engine.dispose()
    assert client.delete(f"/api/regulations/{record_id}").status_code == 400
    assert sentinel.read_bytes() == b"sentinel"
    assert len(client.get("/api/regulations").json()) == 1


def test_minio_missing_object_keeps_other_exported_attachments(client, create_certificate, monkeypatch):
    uploads = [client.post("/api/attachments", files={"file": (f"{index}.pdf", b"content")}).json()["file_path"] for index in range(2)]
    whole = create_certificate("WHOLE", "整机证书", file_path=uploads[0], file_name="missing.pdf")
    component = create_certificate("PART", file_path=uploads[1], file_name="present.pdf")
    client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": [component]})
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "minio.test")
    def get_object(_bucket, key):
        if key == uploads[0]:
            raise S3Error("NoSuchKey", "missing", key, "request", "host", None)
        response = Mock()
        response.read.return_value = b"present"
        return response
    monkeypatch.setattr(storage, "_client", Mock(get_object=get_object))
    for path, body in [("/api/exports/selection", {"certificate_ids": [whole, component]}), (f"/api/exports/bundles/{whole}", None)]:
        response = client.post(path, json=body) if body else client.get(path)
        assert response.status_code == 200, response.text
        report = json.loads(base64.b64decode(response.headers["X-Cmplc-Report"]))
        assert report["attachments_exported"] == 1
        assert report["missing_attachments"] == ["missing.pdf"]
    assert client.get("/api/attachments/content", params={"file_path": uploads[0]}).status_code == 404
    assert client.get("/api/attachments/record", params={"kind": "certificate", "record_id": whole}).status_code == 404


@pytest.mark.parametrize("error", [S3Error("AccessDenied", "denied", "key", "request", "host", None), ConnectionError("offline")])
def test_minio_service_errors_are_not_reported_as_missing(client, create_certificate, monkeypatch, error):
    key = client.post("/api/attachments", files={"file": ("file.pdf", b"content")}).json()["file_path"]
    certificate = create_certificate("ERROR", "整机证书", file_path=key)
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "minio.test")
    monkeypatch.setattr(storage, "_client", Mock(get_object=Mock(side_effect=error)))
    with pytest.raises(type(error)):
        client.get(f"/api/exports/bundles/{certificate}")
