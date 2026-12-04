import csv
import io
import json
import sqlite3
import zipfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from core.migrations import get_sync_database_url
from models.entities import EacCategoryTag
from scripts.import_sqlite import import_database
from test_migrations_import import legacy_source, migrate
from test_packages import import_package


def eac_payload(client, number="EAC-1", **extra):
    eac = next(item for item in client.get("/api/certificate-types").json() if item["kind"] == "eac")
    return dict(name=number, number=number, type_id=eac["id"], business_type="收获机",
                category="自定义安全认证", certificate_role="whole", **extra)


def record(client, record_id):
    return next(item for item in client.get("/api/certificates").json() if item["id"] == record_id)


@pytest.mark.parametrize("business_type", [None, "", "其他"])
def test_new_certificate_requires_known_business_type(client, business_type):
    body = eac_payload(client)
    body["business_type"] = business_type
    assert client.post("/api/certificates", json=body).status_code == 400
    assert client.get("/api/certificates").json() == []
    assert client.get("/api/certificate-category-tags?kind=eac").json() == []


def test_legacy_edit_can_keep_empty_business_and_omission_preserves_value(client):
    manifest = {
        "format_version": 1,
        "certificate_types": [{"id": 1, "name": "俄罗斯CU认证"}],
        "certificates": [dict(id=1, name="旧证", number="OLD", type_id=1, category="整车认证")],
    }
    assert import_package(client, manifest).status_code == 200
    body = client.get("/api/certificates").json()[0]
    assert body["business_type"] is None
    assert body["certificate_role"] == "whole"
    record_id = body.pop("id")
    body.pop("business_type")
    body["notes"] = "旧记录编辑"
    assert client.put(f"/api/certificates/{record_id}", json=body).status_code == 200
    assert record(client, record_id)["business_type"] is None
    body["business_type"] = "拖拉机"
    assert client.put(f"/api/certificates/{record_id}", json=body).status_code == 200
    body.pop("business_type")
    assert client.put(f"/api/certificates/{record_id}", json=body).status_code == 200
    assert record(client, record_id)["business_type"] == "拖拉机"


@pytest.mark.parametrize("field,value", [("category", ""), ("category", 123), ("category", "x" * 65), ("certificate_role", None)])
def test_new_eac_requires_category_and_role(client, field, value):
    body = eac_payload(client)
    body[field] = value
    assert client.post("/api/certificates", json=body).status_code == 400


def test_tags_survive_delete_rename_and_parallel_saves(client):
    body = eac_payload(client)
    body["category"] = "  安全标签  "
    first = client.post("/api/certificates", json=body)
    assert first.status_code == 200, first.text
    assert record(client, first.json())["category"] == "安全标签"
    assert client.delete(f"/api/certificates/{first.json()}").status_code == 200
    assert client.get("/api/certificate-category-tags?kind=eac").json() == ["安全标签"]
    type_id = body["type_id"]
    types = client.get("/api/certificate-types").json()
    eac = next(item for item in types if item["id"] == type_id)
    eac["name"] = "已改名的 CU"
    assert client.put(f"/api/certificate-types/{type_id}", json=eac).status_code == 200
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(
            lambda number: client.post("/api/certificates", json={**body, "number": number}),
            ["PARALLEL-1", "PARALLEL-2"],
        ))
    assert all(item.status_code == 200 for item in results), [item.text for item in results]
    assert client.get("/api/certificate-category-tags?kind=eac").json() == ["安全标签"]
    assert client.get("/api/certificate-category-tags?kind=emark").status_code == 422


def test_eac_role_controls_links_and_bundle_independently_of_label(client, create_certificate):
    whole = client.post("/api/certificates", json=eac_payload(client)).json()
    part_body = eac_payload(client, "EAC-PART")
    part_body.update(category="整车认证", certificate_role="component")
    part = client.post("/api/certificates", json=part_body).json()
    assert client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": [part]}).status_code == 200
    body = record(client, whole)
    body["category"] = "任意新分类"
    assert client.put(f"/api/certificates/{whole}", json=body).status_code == 200
    assert len(client.get("/api/certificate-links").json()) == 1
    listing = client.get(f"/api/exports/bundles/{whole}?mode=list")
    assert listing.status_code == 200
    rows = list(csv.DictReader(io.StringIO(listing.content.decode("utf-8-sig"))))
    assert [row["业务类型"] for row in rows] == ["收获机", "收获机"]
    assert [row["编号"] for row in rows] == ["EAC-1", "EAC-PART"]
    assert client.get(f"/api/exports/bundles/{part}?mode=list").status_code == 400
    body["certificate_role"] = "component"
    assert client.put(f"/api/certificates/{whole}", json=body).status_code == 200
    assert client.get("/api/certificate-links").json() == []
    parent = create_certificate("PARENT", "整机证书")
    assert client.put(f"/api/certificates/{whole}/parent-links", json={"whole_certificate_ids": [parent]}).status_code == 200
    body["certificate_role"] = "whole"
    assert client.put(f"/api/certificates/{whole}", json=body).status_code == 200
    assert client.get("/api/certificate-links").json() == []


def test_non_eac_ignores_role_and_does_not_populate_tags(client, create_certificate):
    whole = create_certificate("NON-EAC", "整机证书", certificate_role="component")
    assert client.get(f"/api/exports/bundles/{whole}?mode=list").status_code == 200
    assert client.get("/api/certificate-category-tags?kind=eac").json() == []


def test_package_round_trip_keeps_business_roles_and_tags(client):
    record_id = client.post("/api/certificates", json=eac_payload(client)).json()
    response = client.post("/api/exports/selection", json={"certificate_ids": [record_id], "regulation_ids": []})
    assert response.status_code == 200, response.text
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
    assert manifest["eac_category_tags"] == ["自定义安全认证"]
    assert client.delete(f"/api/certificates/{record_id}").status_code == 200
    manifest["eac_category_tags"].append("已无证书使用的标签")
    imported = import_package(client, manifest)
    assert imported.status_code == 200, imported.text
    body = client.get("/api/certificates").json()[0]
    assert body["certificate_role"] == "whole" and body["business_type"] == "收获机"
    assert set(client.get("/api/certificate-category-tags?kind=eac").json()) == {"自定义安全认证", "已无证书使用的标签"}


def test_failed_package_rolls_back_tags_and_legacy_empty_category_is_editable(client):
    manifest = {
        "format_version": 1,
        "eac_category_tags": ["待回滚标签"],
        "certificates": [{"name": "invalid", "number": "BAD", "type_id": 999}],
    }
    assert import_package(client, manifest).status_code == 400
    assert client.get("/api/certificate-category-tags?kind=eac").json() == []
    manifest.update(
        certificate_types=[{"id": 1, "name": "俄罗斯CU认证"}],
        certificates=[dict(name="legacy", number="EMPTY", type_id=1, category="")],
        eac_category_tags=[],
    )
    assert import_package(client, manifest).status_code == 200
    body = client.get("/api/certificates").json()[0]
    body["notes"] = "保留历史空分类"
    assert client.put(f"/api/certificates/{body['id']}", json=body).status_code == 200


def test_upgrade_v3_preserves_old_text_and_links(tmp_path):
    database = tmp_path / "v3.db"
    assert migrate(database, "c1mplc0003").returncode == 0
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO certificate_types (id, name, kind) VALUES (1, '俄罗斯CU认证', '')")
        for record_id, category in [(1, "整车认证"), (2, "历史自定分项")]:
            connection.execute("INSERT INTO certificates (id, name, number, normalized_number, type_id, category) VALUES (?, 'old', ?, ?, 1, ?)",
                               (record_id, str(record_id), str(record_id), category))
        connection.execute("INSERT INTO certificate_links (whole_certificate_id, component_certificate_id) VALUES (1, 2)")
    result = migrate(database)
    assert result.returncode == 0, result.stderr
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("SELECT kind FROM certificate_types WHERE id = 1").fetchall() == [("eac",)]
        assert connection.execute("SELECT category, business_type, certificate_role FROM certificates ORDER BY id").fetchall() == [
            ("整车认证", None, "whole"), ("历史自定分项", None, "component"),
        ]
        assert connection.execute("SELECT COUNT(*) FROM certificate_links").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM eac_category_tags").fetchone()[0] == 2
    assert migrate(database).returncode == 0


def test_sqlite_import_merges_source_tags_and_optional_fields(client, tmp_path):
    engine = create_engine(get_sync_database_url())
    with closing(legacy_source()) as source, Session(engine) as session:
        source.execute("ALTER TABLE certificates ADD COLUMN business_type TEXT")
        source.execute("ALTER TABLE certificates ADD COLUMN certificate_role TEXT")
        source.execute("UPDATE certificates SET category='新分类', business_type='收获机', certificate_role='whole'")
        source.execute("CREATE TABLE eac_category_tags (label TEXT)")
        source.execute("INSERT INTO eac_category_tags VALUES ('保留候选')")
        import_database(source, session, tmp_path)
        session.commit()
        assert set(session.scalars(select(EacCategoryTag.label))) == {"新分类", "保留候选"}
    body = client.get("/api/certificates").json()[0]
    assert body["business_type"] == "收获机" and body["certificate_role"] == "whole"
