import io
import json
import sqlite3
import zipfile
from contextlib import closing

from services.rops import normalize_rops_kind
from tests.test_migrations_import import migrate


def _make_package(manifest: dict) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
    return buffer.getvalue()


def test_normalize_rops_kind_strips_descriptions():
    assert normalize_rops_kind("CODE 4(安全架)") == "CODE 4"
    assert normalize_rops_kind("CODE 4(驾驶室)") == "CODE 4"
    assert normalize_rops_kind("CODE 6(窄轮距前置安全架)") == "CODE 6"
    assert normalize_rops_kind("CODE 7(窄轮距安全架)") == "CODE 7"
    assert normalize_rops_kind("CODE 4（驾驶室）") == "CODE 4"
    assert normalize_rops_kind("CODE 7") == "CODE 7"
    assert normalize_rops_kind(None) is None


def test_rops_kind_normalized_on_api_write_and_legacy_backup_import(client):
    types = {item["kind"]: item for item in client.get("/api/certificate-types").json()}
    rops_type = types["rops"]
    emark_type = types["emark"]

    res1 = client.post(
        "/api/certificates",
        json={
            "name": "ROPS测试",
            "number": "ROPS-NORM-01",
            "type_id": rops_type["id"],
            "category": "整车认证",
            "business_type": "拖拉机",
            "rops_kind": "CODE 7(窄轮距安全架)",
            "file_path": None,
            "file_name": None,
        },
    )
    assert res1.status_code == 200, res1.text

    res2 = client.post(
        "/api/certificates",
        json={
            "name": "emark ROPS零部件",
            "number": "EMARK-ROPS-01",
            "type_id": emark_type["id"],
            "category": "零部件证书",
            "business_type": "拖拉机",
            "component_type": "翻车保护结构(ROPS)",
            "component_detail": "CODE 6(窄轮距前置安全架)",
            "file_path": None,
            "file_name": None,
        },
    )
    assert res2.status_code == 200, res2.text

    certs = {item["number"]: item for item in client.get("/api/certificates").json()}
    assert certs["ROPS-NORM-01"]["rops_kind"] == "CODE 7"
    assert certs["EMARK-ROPS-01"]["component_detail"] == "CODE 6"

    # 旧存档导入兼容
    manifest = {
        "format_version": 1,
        "certificate_types": [rops_type, emark_type],
        "certificates": [
            {
                "id": 501,
                "name": "旧存档ROPS",
                "number": "LEGACY-ROPS-501",
                "type_id": rops_type["id"],
                "category": "整车认证",
                "business_type": "拖拉机",
                "rops_kind": "CODE 4(安全架)",
                "annual_review_policy": "inherit",
            },
            {
                "id": 502,
                "name": "旧存档emark ROPS",
                "number": "LEGACY-EMARK-ROPS-502",
                "type_id": emark_type["id"],
                "category": "零部件证书",
                "business_type": "拖拉机",
                "component_type": "翻车保护结构(ROPS)",
                "component_detail": "CODE 4(驾驶室)",
                "annual_review_policy": "inherit",
            },
        ],
        "regulations": [],
        "attachments": [],
        "certificate_links": [],
        "tire_pairings": [],
        "annual_review_records": [],
    }
    imported = client.post(
        "/api/imports/selection",
        files={"file": ("legacy_rops.tcbackup", _make_package(manifest), "application/zip")},
    )
    assert imported.status_code == 200, imported.text
    assert imported.json()["certificates_imported"] == 2

    all_certs = {item["number"]: item for item in client.get("/api/certificates").json()}
    assert all_certs["LEGACY-ROPS-501"]["rops_kind"] == "CODE 4"
    assert all_certs["LEGACY-EMARK-ROPS-502"]["component_detail"] == "CODE 4"


def test_migration_c1mplc0008_normalizes_legacy_rops_values(tmp_path):
    database = tmp_path / "legacy_rops.db"
    assert migrate(database, "c1mplc0007").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (1, 'ROPS OECD认证', 'rops')")
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (2, '欧盟emark认证', 'emark')")
        connection.execute(
            "INSERT INTO certificates (id, name, number, normalized_number, type_id, category, rops_kind) "
            "VALUES (1, 'r1', 'R-1', 'R1', 1, '整车认证', 'CODE 4(驾驶室)')"
        )
        connection.execute(
            "INSERT INTO certificates (id, name, number, normalized_number, type_id, category, component_type, component_detail) "
            "VALUES (2, 'r2', 'R-2', 'R2', 2, '零部件证书', '翻车保护结构(ROPS)', 'CODE 7(窄轮距安全架)')"
        )
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("SELECT rops_kind FROM certificates WHERE id = 1").fetchone()[0] == "CODE 4"
        assert connection.execute("SELECT component_detail FROM certificates WHERE id = 2").fetchone()[0] == "CODE 7"
