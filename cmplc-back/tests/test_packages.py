import io
import json
import zipfile
import struct
from pathlib import Path
from unittest.mock import Mock

import pytest

from core.config import settings
from services.package_limits import PackageLimitError, PackageReader


def package_bytes(manifest, entries=None):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
        for name, content in (entries or {}).items():
            archive.writestr(name, content)
    return buffer.getvalue()


def sample_manifest():
    return {
        "format_version": 1,
        "certificate_types": [{"id": 1, "name": "sample", "reminder_days": 0}],
        "certificates": [dict(id=index, name=f"T{index}", number=f"T{index}", type_id=1, category="零部件证书") for index in range(1, 5)],
        "tire_pairings": [],
    }


def import_package(client, manifest, entries=None):
    return client.post("/api/imports/selection", files={"file": ("sample.tcbackup", package_bytes(manifest, entries))})


@pytest.mark.parametrize("setting,limit,entries", [
    ("PACKAGE_MAX_UPLOAD_BYTES", 10, {}),
    ("PACKAGE_MAX_MANIFEST_BYTES", 10, {}),
    ("PACKAGE_MAX_ENTRIES", 1, {"extra": b"x"}),
    ("PACKAGE_MAX_ENTRY_BYTES", 80, {"extra": b"x" * 81}),
    ("PACKAGE_MAX_EXPANDED_BYTES", 80, {"a": b"x" * 40, "b": b"x" * 40}),
])
def test_zip_budgets_reject_without_persistence(client, monkeypatch, setting, limit, entries):
    monkeypatch.setattr(settings, setting, limit)
    response = import_package(client, {"format_version": 1}, entries)
    assert response.status_code == 413, response.text
    assert client.get("/api/certificates").json() == []
    assert list(Path(settings.LOCAL_STORAGE_DIR).rglob("*.*")) == []


def test_actual_reads_are_bounded_even_if_metadata_understates_size(monkeypatch):
    monkeypatch.setattr(settings, "PACKAGE_MAX_ENTRY_BYTES", 8)
    reader = PackageReader(package_bytes({}))
    source = io.BytesIO(b"x" * 100)
    monkeypatch.setattr(reader.archive, "open", Mock(return_value=source))
    with reader, pytest.raises(PackageLimitError):
        reader.read("attachment")
    assert reader.expanded == 0


def test_central_directory_is_counted_before_allocating_zip_entries(monkeypatch):
    raw = bytearray(package_bytes({}, {"extra": b"x"}))
    end = raw.rfind(b"PK\x05\x06")
    struct.pack_into("<HH", raw, end + 8, 1, 1)
    monkeypatch.setattr(settings, "PACKAGE_MAX_ENTRIES", 1)
    constructor = Mock(side_effect=AssertionError("ZipFile should not be allocated"))
    monkeypatch.setattr("services.package_limits.zipfile.ZipFile", constructor)
    with pytest.raises(PackageLimitError):
        PackageReader(bytes(raw))
    constructor.assert_not_called()


def test_duplicate_entries_and_invalid_zip_are_rejected(client):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", '{}')
        with pytest.warns(UserWarning):
            archive.writestr("manifest.json", '{}')
    for raw in (buffer.getvalue(), b"invalid zip"):
        response = client.post("/api/imports/selection", files={"file": ("sample.zip", raw)})
        assert response.status_code == 400


@pytest.mark.parametrize("pairs", [[(1, 2), (2, 3)], [(1, 1)]])
def test_invalid_package_pairings_are_rejected_atomically(client, pairs):
    manifest = sample_manifest()
    manifest["tire_pairings"] = [dict(tire_certificate_id=left, paired_tire_certificate_id=right) for left, right in pairs]
    response = import_package(client, manifest)
    assert response.status_code == 400, response.text
    assert client.get("/api/certificates").json() == []
    assert client.get("/api/tire-pairings").json() == []


def test_valid_legacy_package_pairings_and_registered_attachments(client):
    manifest = sample_manifest()
    manifest["tire_pairings"] = [dict(tire_certificate_id=left, paired_tire_certificate_id=right) for left, right in [(1, 2), (3, 4)]]
    manifest["attachments"] = [{"file_path": "a.pdf", "entry_path": "attachments/a.pdf"}]
    manifest["certificates"][0]["file_path"] = "a.pdf"
    response = import_package(client, manifest, {"attachments/a.pdf": b"attachment"})
    assert response.status_code == 200, response.text
    assert response.json()["attachments_imported"] == 1
    assert len(client.get("/api/tire-pairings").json()) == 2
    certificate = client.get("/api/certificates").json()[0]
    assert client.get("/api/attachments/content", params={"file_path": certificate["file_path"]}).content == b"attachment"
    report = import_package(client, manifest, {"attachments/a.pdf": b"attachment"}).json()
    assert report["certificates_imported"] == 0
    assert len(client.get("/api/tire-pairings").json()) == 2
    assert next(item for item in client.get("/api/certificate-types").json() if item["name"] == "sample")["reminder_days"] == 0


def test_target_pairing_conflict_preserves_existing_pair(client):
    first = sample_manifest()
    first["tire_pairings"] = [{"tire_certificate_id": 1, "paired_tire_certificate_id": 2}]
    assert import_package(client, first).status_code == 200
    before = client.get("/api/tire-pairings").json()
    first["tire_pairings"] = [{"tire_certificate_id": 2, "paired_tire_certificate_id": 3}]
    response = import_package(client, first)
    assert response.status_code == 200
    assert response.json()["skipped_items"]
    assert client.get("/api/tire-pairings").json() == before


def test_mapping_duplicate_certificates_cannot_create_self_pair(client):
    manifest = sample_manifest()
    manifest["certificates"][1]["number"] = manifest["certificates"][0]["number"]
    manifest["tire_pairings"] = [{"tire_certificate_id": 1, "paired_tire_certificate_id": 2}]
    response = import_package(client, manifest)
    assert response.status_code == 400
    assert client.get("/api/certificates").json() == []


def test_bad_relationship_rolls_back_uploaded_objects(client):
    manifest = sample_manifest()
    manifest["attachments"] = [{"file_path": "a.pdf", "entry_path": "attachments/a.pdf"}]
    manifest["certificates"][0]["file_path"] = "a.pdf"
    manifest["certificate_links"] = [{"whole_certificate_id": 1, "component_certificate_id": 2}]
    response = import_package(client, manifest, {"attachments/a.pdf": b"attachment"})
    assert response.status_code == 400
    assert client.get("/api/certificates").json() == []
    assert list(Path(settings.LOCAL_STORAGE_DIR).rglob("*.pdf")) == []
