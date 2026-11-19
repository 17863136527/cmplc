import base64
import csv
import io
import json
import zipfile
from unittest.mock import Mock

import pytest

from core.security import get_current_user
from main import app
from services.storage import storage


def report_of(response):
    return json.loads(base64.b64decode(response.headers["X-Cmplc-Report"]))


def rows_of(raw):
    assert raw.startswith(b"\xef\xbb\xbf")
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def upload(client, name, data):
    response = client.post("/api/attachments", files={"file": (name, data)})
    assert response.status_code == 200
    return response.json()["file_path"]


def link(client, whole_id, component_ids):
    response = client.put(f"/api/certificates/{whole_id}/links", json={"component_certificate_ids": component_ids})
    assert response.status_code == 200


def test_both_modes_cover_whole_and_all_linked_components_in_order(client, create_certificate):
    whole_key = upload(client, "整机.pdf", b"whole")
    part_key = upload(client, "灯具.pdf", b"lamp")
    whole = create_certificate("W", "整机证书", name="归档整机", file_path=whole_key, file_name="整机.pdf")
    last = create_certificate("C-LAST", component_type="玻璃", component_detail="前风挡", sort_order=9)
    first = create_certificate("C-FIRST", name="前照灯", component_type="灯具", component_detail="前照灯", manufacturer="灯具厂家",
                               platform="F4000", notes="=1+1", file_path=part_key, file_name="灯具.pdf", sort_order=1)
    create_certificate("UNRELATED", sort_order=0)
    link(client, whole, [last, first])

    bundle = client.get(f"/api/exports/bundles/{whole}")
    assert bundle.status_code == 200
    assert bundle.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(io.BytesIO(bundle.content)) as archive:
        files_rows = rows_of(archive.read("证书清单.csv"))
        assert len(archive.namelist()) == 3
        assert archive.read(files_rows[0]["附件相对路径"]) == b"whole"
        assert archive.read(files_rows[1]["附件相对路径"]) == b"lamp"
        assert files_rows[2]["附件相对路径"] == ""
    files_report = report_of(bundle)
    assert files_report["certificates_exported"] == 3
    assert files_report["attachments_exported"] == 2
    assert files_report["certificates_without_attachments"] == 1
    assert files_report["export_mode"] == "files"
    assert files_report["package_path"].endswith(".zip")

    listing = client.get(f"/api/exports/bundles/{whole}", params={"mode": "list"})
    assert listing.status_code == 200
    assert listing.headers["content-type"].startswith("text/csv")
    list_rows = rows_of(listing.content)
    assert [row["编号"] for row in list_rows] == ["W", "C-FIRST", "C-LAST"]
    assert [row["层级"] for row in list_rows] == ["整机总证书", "零部件分项证书", "零部件分项证书"]
    assert [row["序号"] for row in list_rows] == ["1", "2", "3"]
    assert all(row["整机名称"] == "归档整机" and row["整机证书编号"] == "W" for row in list_rows)
    assert list_rows[1]["零部件类型"] == "灯具"
    assert list_rows[1]["零部件细分"] == "前照灯"
    assert list_rows[1]["厂家"] == "灯具厂家"
    assert list_rows[1]["原附件文件名"] == "灯具.pdf"
    assert list_rows[1]["备注"] == "'=1+1"
    assert list_rows[2]["附件情况"] == "未上传"
    for files_row, list_row in zip(files_rows, list_rows):
        assert {key: value for key, value in files_row.items() if key not in {"附件相对路径", "附件情况"}} == {
            key: value for key, value in list_row.items() if key not in {"附件相对路径", "附件情况"}
        }
    list_report = report_of(listing)
    assert list_report["attachments_exported"] == 0
    assert list_report["certificates_exported"] == 3
    assert list_report["export_mode"] == "list"
    assert list_report["package_path"].endswith(".csv")


def test_list_mode_works_with_storage_offline_and_keeps_missing_reference(client, create_certificate, monkeypatch):
    key = upload(client, "missing.pdf", b"missing")
    whole = create_certificate("W", "整机证书", file_path=key, file_name="missing.pdf")
    storage.delete(key)
    read = Mock(side_effect=ConnectionError("storage offline"))
    monkeypatch.setattr(storage, "get", read)
    response = client.get(f"/api/exports/bundles/{whole}?mode=list")
    assert response.status_code == 200
    read.assert_not_called()
    row = rows_of(response.content)[0]
    assert row["原附件文件名"] == "missing.pdf"
    assert row["附件情况"] == "已登记（未核验文件）"
    assert row["附件相对路径"] == ""
    assert report_of(response)["missing_attachments"] == []


def test_files_mode_retains_rows_for_missing_attachments(client, create_certificate):
    key = upload(client, "missing.pdf", b"missing")
    whole = create_certificate("W", "整机证书", file_path=key, file_name="missing.pdf")
    component = create_certificate("C")
    link(client, whole, [component])
    storage.delete(key)
    response = client.get(f"/api/exports/bundles/{whole}?mode=files")
    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        rows = rows_of(archive.read("证书清单.csv"))
        assert len(rows) == 2
        assert rows[0]["附件情况"] == "附件缺失"
        assert archive.namelist() == ["证书清单.csv"]
    assert report_of(response)["missing_attachments"] == ["missing.pdf"]


@pytest.mark.parametrize("category", ["整机证书", "整车证书", "整车认证"])
def test_reader_can_export_empty_assembly_in_both_modes(client, create_certificate, category):
    whole = create_certificate("W", category)
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "reader", "roles": []}
    for mode in ("list", "files"):
        response = client.get(f"/api/exports/bundles/{whole}?mode={mode}")
        assert response.status_code == 200
        assert report_of(response)["certificates_exported"] == 1


@pytest.mark.parametrize("mode", ["list", "files"])
def test_bundle_rejects_component_or_unknown_id(client, create_certificate, mode):
    component = create_certificate("C")
    assert client.get(f"/api/exports/bundles/{component}?mode={mode}").status_code == 400
    assert client.get(f"/api/exports/bundles/999999?mode={mode}").status_code == 400


def test_unknown_mode_is_rejected(client, create_certificate):
    whole = create_certificate("W", "整机证书")
    assert client.get(f"/api/exports/bundles/{whole}?mode=invalid").status_code == 422
