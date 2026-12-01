import sqlite3
from contextlib import closing

from tests.test_migrations_import import migrate


def test_coc_certificate_type_seeded_and_allows_empty_category(client, create_certificate):
    types = client.get("/api/certificate-types").json()
    coc = next((item for item in types if item["kind"] == "coc"), None)
    assert coc is not None
    assert coc["name"] == "整机COC文件"
    assert coc["default_validity_months"] is None

    created = client.post(
        "/api/certificates",
        json={
            "name": "P7000 整机COC文件",
            "number": "COC-2026-001",
            "type_id": coc["id"],
            "category": "",
            "business_type": "拖拉机",
            "platform": "M7000",
            "file_path": None,
            "file_name": None,
        },
    )
    assert created.status_code == 200, created.text
    coc_id = created.json()

    certs = {item["id"]: item for item in client.get("/api/certificates").json()}
    assert certs[coc_id]["category"] == ""
    assert certs[coc_id]["type_kind"] == "coc"
    assert certs[coc_id]["certificate_role"] == "whole"

    # 整机COC文件作为整机，可关联下属零部件证书
    part_id = create_certificate("COC-PART-01", "零部件证书", component_type="轮胎")
    link_res = client.put(f"/api/certificates/{coc_id}/links", json={"component_certificate_ids": [part_id]})
    assert link_res.status_code == 200, link_res.text


def test_migration_c1mplc0009_adds_coc_type_for_existing_database(tmp_path):
    database = tmp_path / "existing_coc.db"
    assert migrate(database, "c1mplc0008").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (1, '欧盟emark认证', 'emark')")
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        rows = connection.execute("SELECT name, kind FROM certificate_types ORDER BY id").fetchall()
        assert ("整机COC文件", "coc") in rows
