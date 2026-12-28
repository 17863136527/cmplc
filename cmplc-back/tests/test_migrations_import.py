import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from contextlib import closing
import hashlib

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from core.database import Base
from models.entities import CertificateType, TirePairingLock
from scripts.import_sqlite import import_database, source_type_configs
from services.seed import DEFAULT_TYPES


def migrate(database: Path, revision="head"):
    environment = {**os.environ, "DATABASE_URL": f"sqlite+aiosqlite:///{database}", "PYTHONIOENCODING": "utf-8"}
    return subprocess.run(
        [sys.executable, "-c", "from alembic import command; from core.migrations import get_alembic_config; import sys; command.upgrade(get_alembic_config(), sys.argv[1])", revision],
        cwd=Path(__file__).resolve().parents[1], env=environment, capture_output=True, text=True, encoding="utf-8",
    )


@pytest.mark.parametrize("existing_v2", [True, False])
def test_new_and_existing_database_upgrade(tmp_path, existing_v2):
    database = tmp_path / "migration.db"
    valid_key = "objects/" + "a" * 32 + ".pdf"
    if existing_v2:
        assert migrate(database, "c1mplc0002").returncode == 0
        with closing(sqlite3.connect(database)) as connection, connection:
            connection.execute("INSERT INTO regulations (title, region, category, file_path) VALUES ('valid', 'EU', 'test', ?)", (valid_key,))
            connection.execute("INSERT INTO regulations (title, region, category, file_path) VALUES ('invalid', 'EU', 'test', '../bad')")
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone()[0] == "c1mplc0012"
        assert connection.execute("SELECT id FROM tire_pairing_lock").fetchall() == [(1,)]
        assert connection.execute("SELECT key FROM attachments").fetchall() == ([(valid_key,)] if existing_v2 else [])
    if existing_v2:
        assert "../bad" in result.stderr
    assert migrate(database).returncode == 0


def test_multi_attachment_upgrade_backfills_legacy_rows(tmp_path):
    database = tmp_path / "legacy-attachments.db"
    result = migrate(database, "c1mplc0011")
    assert result.returncode == 0, result.stderr
    key = "objects/" + "b" * 32 + ".pdf"
    with closing(sqlite3.connect(database)) as db, db:
        db.execute("INSERT INTO certificate_types (id, name) VALUES (10, 'legacy')")
        db.execute("""
            INSERT INTO certificates (id, name, number, normalized_number, type_id, category, file_path, file_name)
            VALUES (7, 'A', 'A', 'A', 10, 'test', ?, '原件.pdf')
        """, (key,))
        db.executemany("""
            INSERT INTO regulations (id, title, region, category, file_path, file_name)
            VALUES (?, 'R', 'EU', 'test', ?, ?)
        """, [(7, key, ""), (8, key, None), (9, "", "stale"), (10, None, None)])
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as db:
        assert db.execute("""
            SELECT entity_type, entity_id, file_path, file_name, sort_order FROM record_attachments
            ORDER BY entity_type, entity_id
        """).fetchall() == [
            ("certificate", 7, key, "原件.pdf", 0),
            ("regulation", 7, key, key, 0),
            ("regulation", 8, key, key, 0),
        ]
        assert db.execute("SELECT file_path, file_name FROM regulations ORDER BY id").fetchall() == [
            (key, key), (key, key), (None, None), (None, None),
        ]
        indexes = {row[1] for row in db.execute("PRAGMA index_list(record_attachments)")}
        assert {"ix_record_attachments_entity", "ix_record_attachments_file_path"} <= indexes


def test_upgrade_stops_before_schema_changes_on_invalid_history(tmp_path):
    database = tmp_path / "invalid.db"
    assert migrate(database, "c1mplc0002").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name) VALUES (1, 'test')")
        for number in range(1, 4):
            connection.execute("INSERT INTO certificates (id, name, number, normalized_number, type_id, category) VALUES (?, ?, ?, ?, 1, 'test')", (number, str(number), str(number), str(number)))
        connection.execute("INSERT INTO tire_pairings (tire_certificate_id, paired_tire_certificate_id) VALUES (1, 2), (2, 3)")
    result = migrate(database)
    assert result.returncode != 0
    assert "(2, 3)" in result.stderr
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone()[0] == "c1mplc0002"
        assert connection.execute("SELECT COUNT(*) FROM tire_pairings").fetchone()[0] == 2
        assert connection.execute("SELECT name FROM sqlite_master WHERE name='attachments'").fetchall() == []


def legacy_source():
    source = sqlite3.connect(":memory:")
    source.row_factory = sqlite3.Row
    source.executescript("""
        CREATE TABLE certificate_types (id INTEGER PRIMARY KEY, name TEXT, default_validity_months INTEGER,
            reminder_days INTEGER, annual_review_enabled INTEGER, annual_review_interval_months INTEGER,
            annual_review_reminder_days INTEGER);
        CREATE TABLE certificates (id INTEGER PRIMARY KEY, name TEXT, number TEXT, type_id INTEGER, category TEXT,
            issue_date TEXT, expiry_date TEXT, file_path TEXT, file_name TEXT, notes TEXT, sort_order INTEGER);
        CREATE TABLE regulations (id INTEGER PRIMARY KEY, title TEXT, region TEXT, category TEXT,
            file_path TEXT, file_name TEXT, description TEXT, sort_order INTEGER);
    """)
    source.execute("INSERT INTO certificate_types VALUES (1, ?, 36, 30, 1, 6, 0)", (DEFAULT_TYPES[0][0],))
    source.execute("INSERT INTO certificates VALUES (1, 'legacy', 'LEGACY-1', 1, '整车认证', '2026-01-31', NULL, NULL, NULL, NULL, 0)")
    return source


@pytest.mark.parametrize("existing_data", [True, False])
def test_import_preserves_source_for_empty_target_and_reports_merge(tmp_path, existing_data):
    engine = create_engine(f"sqlite:///{tmp_path / 'target.db'}")
    Base.metadata.create_all(engine)
    with closing(legacy_source()) as source, Session(engine) as session:
        session.add(TirePairingLock(id=1, version=0))
        for name, kind, months, days in DEFAULT_TYPES:
            session.add(CertificateType(name=name, kind=kind, default_validity_months=months, reminder_days=days))
        session.flush()
        target = session.scalar(select(CertificateType).where(CertificateType.name == DEFAULT_TYPES[0][0]))
        if existing_data:
            target.reminder_days = 45
            session.flush()
        differences = import_database(source, session, tmp_path)
        session.commit()
        if existing_data:
            assert target.reminder_days == 45
            assert target.annual_review_enabled is False
            assert any("annual_review_enabled" in item for item in differences)
            assert any("reminder_days" in item for item in differences)
        else:
            assert differences == []
            assert target.default_validity_months == 36
            assert target.reminder_days == 30
            assert target.annual_review_enabled is True
            assert target.annual_review_interval_months == 6
            assert target.annual_review_reminder_days == 0
    engine.dispose()


def test_normalized_source_type_conflicts_are_detected_before_import():
    with closing(legacy_source()) as source:
        source.execute("INSERT INTO certificate_types VALUES (2, '欧盟e-mark认证', NULL, 90, 0, 12, 90)")
        source.execute("INSERT INTO certificate_types VALUES (3, '欧盟emark认证', NULL, 30, 1, 6, 15)")
        with pytest.raises(ValueError, match="配置冲突"):
            source_type_configs(source)


def test_sqlite_import_cli_registers_attachment_and_preserves_source(tmp_path):
    source_file = tmp_path / "legacy.db"
    attachments = tmp_path / "legacy-attachments"
    attachments.mkdir()
    (attachments / "scan.pdf").write_bytes(b"legacy attachment")
    with closing(legacy_source()) as source, closing(sqlite3.connect(source_file)) as destination:
        source.execute("UPDATE certificates SET file_path='scan.pdf', file_name='scan.pdf'")
        source.execute("INSERT INTO regulations VALUES (2, 'R', 'EU', 'test', 'scan.pdf', 'rule.pdf', NULL, 0)")
        source.commit()
        source.backup(destination)
    before = hashlib.sha256(source_file.read_bytes()).hexdigest()
    target = tmp_path / "target.db"
    environment = {**os.environ, "DATABASE_URL": f"sqlite+aiosqlite:///{target}",
                   "LOCAL_STORAGE_DIR": str(tmp_path / "target-storage"), "PYTHONIOENCODING": "utf-8"}
    result = subprocess.run([sys.executable, "scripts/import_sqlite.py", "--db", str(source_file), "--attachments", str(attachments)],
                            cwd=Path(__file__).resolve().parents[1], env=environment, capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    assert "导入完成" in result.stdout
    assert hashlib.sha256(source_file.read_bytes()).hexdigest() == before
    with closing(sqlite3.connect(target)) as connection:
        key, policy = connection.execute("SELECT file_path, annual_review_policy FROM certificates").fetchone()
        assert policy == "inherit"
        reg_id, reg_key = connection.execute("SELECT id, file_path FROM regulations").fetchone()
        assert set(connection.execute("SELECT key FROM attachments")) == {(key,), (reg_key,)}
        assert connection.execute(
            "SELECT entity_type, entity_id, file_path, file_name, sort_order FROM record_attachments ORDER BY entity_type"
        ).fetchall() == [("certificate", 1, key, "scan.pdf", 0), ("regulation", reg_id, reg_key, "rule.pdf", 0)]
        assert (tmp_path / "target-storage" / key).read_bytes() == b"legacy attachment"
