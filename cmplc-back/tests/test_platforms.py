import io
import json
import sqlite3
import zipfile
from contextlib import closing

from services.platforms import DEFAULT_PLATFORMS
from tests.test_migrations_import import migrate


def _make_package(manifest: dict) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
    return buffer.getvalue()


def test_default_platforms_and_crud_with_delete_guard(client, create_certificate):
    listed = client.get("/api/platforms")
    assert listed.status_code == 200
    items = listed.json()
    names = [item["name"] for item in items]
    assert names == list(DEFAULT_PLATFORMS)
    assert "M6000及以上" not in names
    for expected in ("M6000", "M7000", "M8000", "E8000", "F3000"):
        assert expected in names

    # 新增平台及校验
    bad_alias = client.post("/api/platforms", json={"name": "M6000及以上"})
    assert bad_alias.status_code == 400
    assert "M6000" in bad_alias.json()["detail"]

    bad_sep = client.post("/api/platforms", json={"name": "A、B"})
    assert bad_sep.status_code == 400

    dup = client.post("/api/platforms", json={"name": "M7000"})
    assert dup.status_code == 400

    added = client.post("/api/platforms", json={"name": "M6000L"})
    assert added.status_code == 200
    created_platform = added.json()
    assert created_platform["name"] == "M6000L"
    assert created_platform["certificate_count"] == 0

    # 创建挂载到 M6000L 与 M7000 的证书，验证精确计数不发生子串误判
    cert_id = create_certificate("PLAT-001", platform="M6000L、M7000")
    after_cert = {item["name"]: item for item in client.get("/api/platforms").json()}
    assert after_cert["M6000L"]["certificate_count"] == 1
    assert after_cert["M7000"]["certificate_count"] == 1
    assert after_cert["M6000"]["certificate_count"] == 0

    # 有证书时禁止删除
    blocked = client.delete(f"/api/platforms/{created_platform['id']}")
    assert blocked.status_code == 400
    assert "禁止删除" in blocked.json()["detail"]

    # 无证书的 M6000（即使 M6000L 有证书）可以删除
    m6000_id = after_cert["M6000"]["id"]
    deleted_m6000 = client.delete(f"/api/platforms/{m6000_id}")
    assert deleted_m6000.status_code == 200

    # 删除关联证书后允许删除 M6000L
    assert client.delete(f"/api/certificates/{cert_id}").status_code == 200
    deleted_m6000l = client.delete(f"/api/platforms/{created_platform['id']}")
    assert deleted_m6000l.status_code == 200
    remaining_names = [item["name"] for item in client.get("/api/platforms").json()]
    assert "M6000L" not in remaining_names


def test_legacy_m6000_alias_normalized_on_write_and_legacy_backup_import(client, create_certificate):
    # 直接通过 API 写入旧平台名，自动归一化并去重
    cert_id = create_certificate("LEGACY-PLAT-01", platform="P4000、M6000及以上、M6000")
    certs = {item["id"]: item for item in client.get("/api/certificates").json()}
    assert certs[cert_id]["platform"] == "P4000、M6000"

    # 导入旧版（无 platforms 字段）且包含 M6000及以上 与历史自定义平台的 .tcbackup 分享包
    emark = next(item for item in client.get("/api/certificate-types").json() if item["kind"] == "emark")
    manifest = {
        "format_version": 1,
        "certificate_types": [emark],
        "certificates": [
            {
                "id": 901,
                "name": "旧存档整机证书",
                "number": "OLD-BACKUP-M6000",
                "type_id": emark["id"],
                "category": "整机证书",
                "business_type": "拖拉机",
                "platform": "M6000及以上、OLD9000、M6000",
                "model_type": "T6",
                "model_variant": "V6",
                "annual_review_policy": "inherit",
            }
        ],
        "regulations": [],
        "attachments": [],
        "certificate_links": [],
        "tire_pairings": [],
        "annual_review_records": [],
    }
    raw_pkg = _make_package(manifest)
    response = client.post(
        "/api/imports/selection",
        files={"file": ("legacy.tcbackup", raw_pkg, "application/zip")},
    )
    assert response.status_code == 200, response.text
    assert response.json()["certificates_imported"] == 1

    imported = next(item for item in client.get("/api/certificates").json() if item["number"] == "OLD-BACKUP-M6000")
    assert imported["platform"] == "M6000、OLD9000"

    platforms_by_name = {item["name"]: item for item in client.get("/api/platforms").json()}
    assert "OLD9000" in platforms_by_name
    assert platforms_by_name["OLD9000"]["certificate_count"] == 1
    assert platforms_by_name["M6000"]["certificate_count"] == 2
    assert "M6000及以上" not in platforms_by_name


def test_migration_c1mplc0007_renames_legacy_m6000_and_preserves_custom_platforms(tmp_path):
    database = tmp_path / "legacy_platforms.db"
    assert migrate(database, "c1mplc0006").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (1, '欧盟emark认证', 'emark')")
        connection.execute(
            "INSERT INTO certificates (id, name, number, normalized_number, type_id, category, platform) "
            "VALUES (1, 'c1', 'C-1', 'C1', 1, '整机证书', 'M6000及以上')"
        )
        connection.execute(
            "INSERT INTO certificates (id, name, number, normalized_number, type_id, category, platform) "
            "VALUES (2, 'c2', 'C-2', 'C2', 1, '整机证书', 'P4000、M6000及以上、M6000、X9999')"
        )
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        rows = dict(connection.execute("SELECT id, platform FROM certificates").fetchall())
        assert rows[1] == "M6000"
        assert rows[2] == "P4000、M6000、X9999"
        platform_names = [row[0] for row in connection.execute("SELECT name FROM platforms ORDER BY sort_order, id").fetchall()]
        assert platform_names[: len(DEFAULT_PLATFORMS)] == list(DEFAULT_PLATFORMS)
        assert "X9999" in platform_names
        assert "M6000及以上" not in platform_names


def test_sqlite_import_normalizes_legacy_m6000_platform(tmp_path):
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    from core.database import Base
    from models.entities import Certificate, CertificateType, Platform, TirePairingLock
    from scripts.import_sqlite import import_database
    from services.seed import DEFAULT_TYPES

    source = sqlite3.connect(":memory:")
    source.row_factory = sqlite3.Row
    source.executescript("""
        CREATE TABLE certificate_types (id INTEGER PRIMARY KEY, name TEXT, default_validity_months INTEGER,
            reminder_days INTEGER, annual_review_enabled INTEGER, annual_review_interval_months INTEGER,
            annual_review_reminder_days INTEGER);
        CREATE TABLE certificates (id INTEGER PRIMARY KEY, name TEXT, number TEXT, type_id INTEGER, category TEXT,
            issue_date TEXT, expiry_date TEXT, file_path TEXT, file_name TEXT, notes TEXT, platform TEXT, sort_order INTEGER);
        CREATE TABLE regulations (id INTEGER PRIMARY KEY, title TEXT, region TEXT, category TEXT,
            file_path TEXT, file_name TEXT, description TEXT, sort_order INTEGER);
    """)
    source.execute("INSERT INTO certificate_types VALUES (1, ?, 60, 90, 0, 12, 90)", (DEFAULT_TYPES[0][0],))
    source.execute(
        "INSERT INTO certificates VALUES (1, 'legacy-m6', 'LEGACY-M6', 1, '整车认证', '2025-01-01', NULL, NULL, NULL, NULL, 'M6000及以上、LEGACY9', 0)"
    )

    engine = create_engine(f"sqlite:///{tmp_path / 'target.db'}")
    Base.metadata.create_all(engine)
    with closing(source), Session(engine) as session:
        session.add(TirePairingLock(id=1, version=0))
        for name, kind, months, days in DEFAULT_TYPES:
            session.add(CertificateType(name=name, kind=kind, default_validity_months=months, reminder_days=days))
        session.flush()
        import_database(source, session, tmp_path)
        session.commit()
        cert = session.scalar(select(Certificate).where(Certificate.number == "LEGACY-M6"))
        assert cert is not None
        assert cert.platform == "M6000、LEGACY9"
        names = list(session.scalars(select(Platform.name).order_by(Platform.sort_order, Platform.id)))
        assert "M6000" in names
        assert "LEGACY9" in names
        assert "M6000及以上" not in names
    engine.dispose()


def test_platform_type_creation_and_validation(client):
    added = client.post("/api/platforms", json={"name": "T-Track", "platform_type": "收获机"})
    assert added.status_code == 200
    assert added.json()["platform_type"] == "收获机"

    default = client.post("/api/platforms", json={"name": "T-Default"})
    assert default.status_code == 200
    assert default.json()["platform_type"] == "拖拉机"

    bad = client.post("/api/platforms", json={"name": "T-Bad", "platform_type": "挖掘机"})
    assert bad.status_code == 400
    assert "平台类型" in bad.json()["detail"]

    listed = {item["name"]: item for item in client.get("/api/platforms").json()}
    assert listed["T-Track"]["platform_type"] == "收获机"
    assert listed["T-Default"]["platform_type"] == "拖拉机"
