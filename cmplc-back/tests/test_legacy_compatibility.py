import io
import json
import sqlite3
import zipfile
from contextlib import closing

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from core.database import get_db
from main import app
from tests.test_migrations_import import migrate


def _make_package(manifest: dict) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
    return buffer.getvalue()


def test_v1_initial_database_upgrades_cleanly_and_serves_all_apis(tmp_path):
    """模拟系统最初版 (c1mplc0001) 存量数据一路升级到 head (c1mplc0012)，并用当前全部 API 实测读写与导出。"""
    database = tmp_path / "initial_v1.db"
    assert migrate(database, "c1mplc0001").returncode == 0

    with closing(sqlite3.connect(database)) as connection, connection:
        connection.executemany(
            "INSERT INTO certificate_types (id, name, default_validity_months, reminder_days) VALUES (?, ?, ?, ?)",
            [
                (1, "俄罗斯CU认证", 60, 90),
                (2, "欧盟emark认证", None, 90),
                (3, "欧洲CE认证", None, 60),
                (4, "ROPS OECD认证", None, 90),
                (5, "发动机mar-1认证", 60, 120),
                (6, "RPA4排放认证", 60, 90),
            ],
        )
        # 构造覆盖各类最初版历史数据特征的证书（含空 model_type/model_variant、大小写混杂平台、M6000及以上、带括号 ROPS 等）
        connection.executemany(
            """
            INSERT INTO certificates (
                id, name, number, normalized_number, type_id, category,
                issue_date, expiry_date, platform, component_type, component_detail,
                model_type, model_variant, rops_kind, tire_code, tire_ply_rating, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                # 1: 最初版 emark 整机（缺少 model_type/model_variant，带 M6000及以上 + 小写 p1000 + 大小写自定义平台）
                (1, "早期emark整机", "e24*167/2013*00010*00", "E2416720130001000", 2, "整机证书",
                 "2023-01-01", None, "p1000,M6000及以上、LegacyX、legacyx", None, None, None, None, None, None, None, 1),
                # 2: 最初版 emark ROPS 零部件（带括号细分）
                (2, "早期ROPS零部件", "e24*1322/2014*0020*00", "E2413222014002000", 2, "零部件证书",
                 "2023-02-01", None, "M6000及以上", "翻车保护结构(ROPS)", "CODE 6(窄轮距前置安全架)", None, None, None, None, None, 2),
                # 3 & 4: 轮胎配对
                (3, "早期前胎", "e24*54/2014*1001*00", "E24542014100100", 2, "零部件证书",
                 "2023-03-01", None, None, "轮胎", None, None, None, None, "14.9R24", "8PR", 3),
                (4, "早期后胎", "e24*54/2014*1002*00", "E24542014100200", 2, "零部件证书",
                 "2023-03-01", None, None, "轮胎", None, None, None, None, "16.9R28", "8PR", 4),
                # 5: 最初版 ROPS OECD（带括号描述）
                (5, "早期OECD安全架", "OECD-ROPS-4-100", "OECDROPS4100", 4, "整车认证",
                 "2022-05-01", None, "P4000", None, None, None, None, "CODE 4(驾驶室)", None, None, 5),
                # 6: 最初版 ROPS OECD（CODE 2 历史非默认代码）
                (6, "早期OECD后置架", "OECD-ROPS-2-101", "OECDROPS2101", 4, "整车认证",
                 "2022-06-01", None, "M2000", None, None, None, None, "CODE 2(后置防翻架)", None, None, 6),
                # 7: 最初版俄罗斯 CU（自定义分类）
                (7, "早期CU整机", "RU C-CN.OLD.001", "RUCCNOLD001", 1, "整车认证",
                 "2022-07-01", "2027-07-01", "M6000及以上、M6000", None, None, None, None, None, None, None, 7),
                # 8: 最初版非 emark 发动机零部件（被 emark 整机跨类型关联）
                (8, "早期发动机MAR1", "MAR1-OLD-001", "MAR1OLD001", 5, "发动机认证",
                 "2023-01-10", "2028-01-10", None, "发动机", None, None, None, None, None, None, 8),
            ],
        )
        connection.executemany(
            "INSERT INTO certificate_links (whole_certificate_id, component_certificate_id) VALUES (?, ?)",
            [(1, 2), (1, 3), (1, 8)],
        )
        connection.execute("INSERT INTO tire_pairings (tire_certificate_id, paired_tire_certificate_id) VALUES (3, 4)")
        connection.execute(
            "INSERT INTO annual_review_records (certificate_id, scheduled_due_date, completed_date, notes) "
            "VALUES (7, '2023-07-01', '2023-06-28', '历史年审')"
        )
        connection.execute(
            "INSERT INTO regulations (id, title, region, category, description, sort_order) "
            "VALUES (1, '旧版欧盟法规', '欧盟', '整车', '最初版法规', 1)"
        )

    # 升级至最新 head 并验证幂等性
    upgraded = migrate(database)
    assert upgraded.returncode == 0, upgraded.stderr
    assert migrate(database).returncode == 0
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone() == ("c1mplc0012",)

    # 使用升级后的真实老库挂载 FastAPI 校验全部核心读写与导出接口
    engine = create_async_engine(f"sqlite+aiosqlite:///{database}", future=True)
    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async def override_db():
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_db
    try:
        test_client = TestClient(app)

        types = {item["name"]: item for item in test_client.get("/api/certificate-types").json()}
        assert "整机COC文件" in types
        assert types["整机COC文件"]["kind"] == "coc"
        assert types["欧盟emark认证"]["kind"] == "emark"
        assert types["ROPS OECD认证"]["kind"] == "rops"
        assert types["俄罗斯CU认证"]["kind"] == "eac"

        platforms = {item["name"]: item for item in test_client.get("/api/platforms").json()}
        assert "M6000及以上" not in platforms
        assert "M6000" in platforms
        assert "LegacyX" in platforms
        assert "legacyx" not in platforms  # 大小写去重无冲突
        # 老证书里的小写 p1000 准确计入 P1000，触发删除保护
        assert platforms["P1000"]["certificate_count"] == 1
        assert test_client.delete(f"/api/platforms/{platforms['P1000']['id']}").status_code == 400

        certs = {item["id"]: item for item in test_client.get("/api/certificates").json()}
        assert len(certs) == 8
        assert all(item["attachments"] == [] for item in certs.values())
        assert test_client.get("/api/regulations").json()[0]["attachments"] == []
        assert test_client.get("/api/annual-reviews").json()[0]["attachments"] == []
        assert all(item["is_placeholder"] is False for item in certs.values())
        assert certs[1]["platform"] == "p1000、M6000、LegacyX"
        assert certs[2]["component_detail"] == "CODE 6"
        assert certs[5]["rops_kind"] == "CODE 4"
        assert certs[6]["rops_kind"] == "CODE 2"
        assert certs[7]["platform"] == "M6000"

        # 编辑保存最初版缺失 business_type/model_type/model_variant 的 emark 整机证书，不得被新必填规则拦截
        old_whole = dict(certs[1])
        old_whole["notes"] = "老证书补充备注"
        updated = test_client.put(f"/api/certificates/{old_whole['id']}", json=old_whole)
        assert updated.status_code == 200, updated.text

        # 导出台账、关系清单、打包清单与分享包全部无错
        assert test_client.post("/api/exports/ledger", json={"ids": [1, 2, 5, 7]}).status_code == 200
        assert test_client.get("/api/exports/relations/1").status_code == 200
        assert test_client.get("/api/exports/bundles/1?mode=list").status_code == 200
        assert test_client.post("/api/exports/selection", json={"certificate_ids": [1, 2, 3, 4], "regulation_ids": [1]}).status_code == 200
        assert test_client.get("/api/certificates/number-conflicts").status_code == 200
    finally:
        app.dependency_overrides.clear()
        import asyncio
        asyncio.run(engine.dispose())


def test_forked_baseline_c1mplc0005_upgrades_without_conflicts(tmp_path):
    """模拟从刚 fork 基线 (c1mplc0005) 升级到 head，包含用户已自建小写 整机coc文件、M6000及以上、带括号 ROPS。"""
    database = tmp_path / "baseline_v5.db"
    assert migrate(database, "c1mplc0005").returncode == 0

    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (1, '欧盟emark认证', 'emark')")
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (2, '整机coc文件', '')")
        connection.execute(
            "INSERT INTO certificates (id, name, number, normalized_number, type_id, category, business_type, platform, model_variant) "
            "VALUES (1, '长变型整机', 'E24-V5-001', 'E24V5001', 1, '整机证书', '拖拉机', 'M6000及以上、P4000', ?)",
            ("V" * 300,),
        )

    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        types = connection.execute("SELECT id, name, kind FROM certificate_types ORDER BY id").fetchall()
        # 大小写匹配的已有 整机coc文件 被原地打标 kind='coc'，不重复插入导致冲突
        assert types == [(1, "欧盟emark认证", "emark"), (2, "整机coc文件", "coc")]
        platform_val = connection.execute("SELECT platform FROM certificates WHERE id = 1").fetchone()[0]
        assert platform_val == "M6000、P4000"


def test_legacy_v1_tcbackup_package_imports_cleanly_into_latest(client):
    """模拟最初版导出的 .tcbackup 分享包（无 is_placeholder / platforms / eac_category_tags / business_type / certificate_role）。"""
    manifest = {
        "format_version": 1,
        "certificate_types": [
            {
                "id": 10,
                "name": "欧盟e-mark认证",
                "default_validity_months": None,
                "reminder_days": 90,
                "annual_review_enabled": False,
                "annual_review_interval_months": 12,
                "annual_review_reminder_days": 90,
            },
            {
                "id": 11,
                "name": "ROPS OECD认证",
                "default_validity_months": None,
                "reminder_days": 90,
                "annual_review_enabled": False,
                "annual_review_interval_months": 12,
                "annual_review_reminder_days": 90,
            },
        ],
        "certificates": [
            {
                "id": 100,
                "name": "老包整机",
                "number": "e4*167/2013*99001*00",
                "type_id": 10,
                "category": "整机证书",
                "platform": "M6000及以上、p1000、OLD_PLAT、old_plat",
                "annual_review_policy": "inherit",
            },
            {
                "id": 101,
                "name": "老包ROPS部件",
                "number": "e4*1322/2014*99002*00",
                "type_id": 10,
                "category": "零部件证书",
                "component_type": "翻车保护结构(ROPS)",
                "component_detail": "CODE 7(窄轮距安全架)",
                "annual_review_policy": "inherit",
            },
            {
                "id": 102,
                "name": "老包OECD证书",
                "number": "OECD-OLD-99003",
                "type_id": 11,
                "category": "整车认证",
                "rops_kind": "CODE 4(安全架)",
                "platform": "M6000及以上",
                "annual_review_policy": "inherit",
            },
        ],
        "regulations": [
            {
                "id": 1,
                "title": "旧分享包法规",
                "region": "欧盟",
                "category": "整车",
                "description": "legacy",
            }
        ],
        "attachments": [],
        "certificate_links": [{"whole_certificate_id": 100, "component_certificate_id": 101}],
        "tire_pairings": [],
        "annual_review_records": [],
    }
    res = client.post(
        "/api/imports/selection",
        files={"file": ("v1_legacy.tcbackup", _make_package(manifest), "application/zip")},
    )
    assert res.status_code == 200, res.text
    report = res.json()
    assert report["certificates_imported"] == 3
    assert report["regulations_imported"] == 1

    certs = {item["number"]: item for item in client.get("/api/certificates").json()}
    assert certs["e4*167/2013*99001*00"]["platform"] == "M6000、p1000、OLD_PLAT"
    assert certs["e4*1322/2014*99002*00"]["component_detail"] == "CODE 7"
    assert certs["OECD-OLD-99003"]["rops_kind"] == "CODE 4"
    assert certs["OECD-OLD-99003"]["platform"] == "M6000"

    platforms = {item["name"]: item for item in client.get("/api/platforms").json()}
    assert "OLD_PLAT" in platforms
    assert "old_plat" not in platforms
    assert platforms["OLD_PLAT"]["certificate_count"] == 1
    assert platforms["P1000"]["certificate_count"] == 1
    assert platforms["M6000"]["certificate_count"] == 2


def test_c1mplc0009_does_not_overwrite_existing_builtin_kind(tmp_path):
    """若用户曾把 emark 类型改名为 整机COC文件，升级 c1mplc0009 不得覆盖其 kind='emark'。"""
    database = tmp_path / "renamed_emark.db"
    assert migrate(database, "c1mplc0008").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (1, '整机COC文件', 'emark')")
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("SELECT id, name, kind FROM certificate_types").fetchall() == [(1, "整机COC文件", "emark")]


def test_c1mplc0007_resumes_cleanly_when_platforms_table_already_exists(tmp_path):
    """模拟 MySQL DDL 隐式提交后重试 c1mplc0007 迁移。"""
    database = tmp_path / "resume_v7.db"
    assert migrate(database, "c1mplc0006").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute(
            "CREATE TABLE platforms (id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(64) NOT NULL UNIQUE, sort_order INTEGER NOT NULL DEFAULT 0)"
        )
        connection.execute("INSERT INTO platforms (name, sort_order) VALUES ('P1000', 0)")
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        names = [row[0] for row in connection.execute("SELECT name FROM platforms ORDER BY sort_order, id").fetchall()]
        assert "P1000" in names and "M6000" in names and "E8000" in names


def test_package_import_upgrading_placeholder_to_whole_clears_invalid_parent_link(client, create_certificate):
    """分享包导入正式整机证书覆盖本地占位零部件时，应自动清理原整机->整机非法链接。"""
    whole_a = create_certificate("WHOLE-A-01", "整机证书", name="整机A")
    res = client.put(
        f"/api/certificates/{whole_a}/links",
        json={"component_certificate_ids": [], "placeholder_components": [{"number": "UPGRADE-WHOLE-X"}]},
    )
    assert res.status_code == 200, res.text
    assert len(client.get("/api/certificate-links").json()) == 1

    emark = next(item for item in client.get("/api/certificate-types").json() if item["kind"] == "emark")
    manifest = {
        "format_version": 1,
        "certificate_types": [emark],
        "certificates": [
            {
                "id": 701,
                "name": "正式整机X",
                "number": "UPGRADE-WHOLE-X",
                "type_id": emark["id"],
                "category": "整机证书",
                "business_type": "拖拉机",
                "model_type": "T",
                "model_variant": "V",
                "annual_review_policy": "inherit",
            }
        ],
        "regulations": [],
        "attachments": [],
        "certificate_links": [],
        "tire_pairings": [],
        "annual_review_records": [],
    }
    imported = client.post(
        "/api/imports/selection",
        files={"file": ("upgrade_whole.tcbackup", _make_package(manifest), "application/zip")},
    )
    assert imported.status_code == 200, imported.text
    assert client.get("/api/certificate-links").json() == []


def test_empty_links_payload_rejected_and_long_placeholder_name_bounded(client, create_certificate):
    whole = create_certificate("WHOLE-GUARD-01", "整机证书", name="整机保护")
    part = create_certificate("PART-GUARD-01", "零部件证书", name="部件保护")
    assert client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": [part]}).status_code == 200

    # 空请求体 {} 必须拒绝，绝不误清空关联
    empty_res = client.put(f"/api/certificates/{whole}/links", json={})
    assert empty_res.status_code == 422
    assert len(client.get("/api/certificate-links").json()) == 1

    # 超长 250 字符编号生成占位名称不超 255 字符
    long_num = "E24-" + "9" * 246
    long_res = client.put(
        f"/api/certificates/{whole}/links",
        json={"component_certificate_ids": [part], "placeholder_components": [{"number": long_num, "component_type": "灯具"}]},
    )
    assert long_res.status_code == 200, long_res.text
    created = long_res.json()["created_placeholders"][0]
    assert len(created["name"]) <= 255

    # 显式传空数组仍可正常清空
    clear_res = client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": []})
    assert clear_res.status_code == 200
    assert client.get("/api/certificate-links").json() == []


def test_import_sqlite_preserves_unused_custom_platforms_from_source_table(tmp_path):
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    from core.database import Base
    from models.entities import CertificateType, Platform, TirePairingLock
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
        CREATE TABLE platforms (id INTEGER PRIMARY KEY, name TEXT, sort_order INTEGER);
    """)
    source.execute("INSERT INTO platforms VALUES (1, 'UNUSED_CUSTOM_99', 50)")

    engine = create_engine(f"sqlite:///{tmp_path / 'target_plat.db'}")
    Base.metadata.create_all(engine)
    with closing(source), Session(engine) as session:
        session.add(TirePairingLock(id=1, version=0))
        for name, kind, months, days in DEFAULT_TYPES:
            session.add(CertificateType(name=name, kind=kind, default_validity_months=months, reminder_days=days))
        session.flush()
        import_database(source, session, tmp_path)
        session.commit()
        names = list(session.scalars(select(Platform.name)))
        assert "UNUSED_CUSTOM_99" in names
    engine.dispose()

