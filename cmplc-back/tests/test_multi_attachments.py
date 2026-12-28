import io
import json
import zipfile
from urllib.parse import unquote

import pytest

from tests.test_bundle_export import report_of, rows_of
from tests.test_packages import import_package


def upload(client, name, content):
    result = client.post("/api/attachments", files={"file": (name, content)})
    assert result.status_code == 200, result.text
    return result.json()


def get_item(client, route, record_id):
    return next(item for item in client.get(f"/api/{route}").json() if item["id"] == record_id)


def content(client, file):
    return client.get("/api/attachments/content", params={"file_path": file["file_path"]})


def review_body(certificate_id, *files):
    return dict(certificate_id=certificate_id, scheduled_due_date="2026-12-31",
                completed_date="2026-12-22", attachments=list(files))


def regulation_body(*files):
    return dict(title="R100", region="EU", category="整车", attachments=list(files))


@pytest.mark.parametrize("route,kind", [
    ("certificates", "certificate"),
    ("regulations", "regulation"),
    ("annual-reviews", "annual_review"),
])
def test_ordered_attachments_crud(client, create_certificate, route, kind):
    a = upload(client, "A.pdf", b"first")
    b = upload(client, "B.png", b"second")
    c = upload(client, "C.pdf", b"third")
    files = [a, dict(a, file_name="duplicate.pdf"), b]
    if kind == "certificate":
        record_id = create_certificate("C", attachments=files)
    else:
        body = regulation_body(*files) if kind == "regulation" else review_body(create_certificate("P"), *files)
        response = client.post(f"/api/{route}", json=body)
        assert response.status_code == 200, response.text
        record_id = response.json()
    url = f"/api/{route}/{record_id}"
    item = get_item(client, route, record_id)
    rows = item["attachments"]
    assert [row["file_name"] for row in rows] == ["A.pdf", "B.png"]
    assert all(isinstance(row["id"], int) for row in rows)
    if kind != "annual_review":
        assert (item.pop("file_path"), item.pop("file_name")) == (a["file_path"], "A.pdf")
    item.pop("attachments")
    assert client.put(url, json=dict(item, notes="unrelated")).status_code == 200
    assert get_item(client, route, record_id)["attachments"] == rows
    assert client.put(url, json=dict(item, attachments=[a, b, c])).status_code == 200
    logs = client.get("/api/operation-logs?action=upload").json()
    assert sum(log["target_kind"] == kind and log["target_id"] == record_id and
               log["detail"] == "更新附件" for log in logs) == 1
    if kind == "annual_review":
        assert any(log["target_kind"] == kind and log["detail"] == "年审附件" for log in logs)
    assert client.put(url, json=dict(item, attachments=[b, a])).status_code == 200
    updated = get_item(client, route, record_id)
    assert updated["attachments"] == rows[::-1]
    if kind != "annual_review":
        assert (updated["file_path"], updated["file_name"]) == (b["file_path"], "B.png")
    assert content(client, c).status_code == 404
    params = dict(kind=kind, record_id=record_id)
    assert client.get("/api/attachments/record", params=params).content == b"second"
    for selector in (dict(attachment_id=rows[0]["id"]), dict(file_path=a["file_path"])):
        assert client.get("/api/attachments/record", params={**params, **selector}).content == b"first"
    assert client.get("/api/attachments/record", params=dict(params, file_path=c["file_path"])).status_code == 404
    assert client.put(url, json=dict(item, attachments=[])).status_code == 200
    cleared = get_item(client, route, record_id)
    assert cleared["attachments"] == []
    if kind != "annual_review":
        assert cleared["file_path"] is cleared["file_name"] is None
    assert content(client, a).status_code == content(client, b).status_code == 404
    last = upload(client, "last.pdf", b"last")
    assert client.put(url, json=dict(item, attachments=[last])).status_code == 200
    assert client.delete(url).status_code == 200
    assert content(client, last).status_code == 404


@pytest.mark.parametrize("files", [None, {}, "x", [None], [{}], [{"file_path": " "}],
                                   [{"file_path": 1}], [{"file_path": "objects/" + "1" * 32}]])
def test_invalid_attachments_rejected(client, create_certificate, files):
    body = review_body(create_certificate("C"))
    body["attachments"] = files
    assert client.post("/api/annual-reviews", json=body).status_code == 400
    assert client.get("/api/annual-reviews").json() == []


@pytest.mark.parametrize("clear", [None, ""])
def test_legacy_write_replaces_all_and_clears(client, create_certificate, clear):
    files = [upload(client, name, b"data") for name in ("a.pdf", "b.pdf")]
    cert = create_certificate("C", attachments=files)
    body = get_item(client, "certificates", cert)
    body.pop("attachments")
    body.update(file_path=files[1]["file_path"], file_name="")
    assert client.put(f"/api/certificates/{cert}", json=body).status_code == 200
    item = get_item(client, "certificates", cert)
    assert len(item["attachments"]) == 1
    assert item["file_name"] == item["attachments"][0]["file_name"] == files[1]["file_path"].split("/")[-1]
    assert content(client, files[0]).status_code == 404
    assert client.put(f"/api/certificates/{cert}", json=dict(body, file_path=clear)).status_code == 200
    assert get_item(client, "certificates", cert)["attachments"] == []
    assert content(client, files[1]).status_code == 404


def test_shared_secondary_files_and_cascade_cleanup(client, create_certificate):
    a, b, c, d, shared = [upload(client, f"{name}.pdf", name.encode()) for name in "abcds"]
    parent = create_certificate("P", attachments=[a, shared])
    review = client.post("/api/annual-reviews", json=review_body(parent, b, shared)).json()
    other = client.post("/api/regulations", json=regulation_body(c, shared)).json()
    assert client.delete(f"/api/regulations/{other}").status_code == 200
    assert content(client, c).status_code == 404
    assert content(client, shared).content == b"s"
    item = get_item(client, "certificates", parent)
    assert client.put(f"/api/certificates/{parent}", json=dict(item, attachments=[a, d])).status_code == 200
    assert content(client, shared).content == b"s"
    review_row = get_item(client, "annual-reviews", review)["attachments"][1]
    assert client.get("/api/attachments/record", params={
        "kind": "certificate", "record_id": parent, "attachment_id": review_row["id"],
    }).status_code == 404
    assert client.delete(f"/api/certificates/{parent}").status_code == 200
    assert client.get("/api/annual-reviews").json() == []
    for file in [a, b, d, shared]:
        assert content(client, file).status_code == 404


def test_failed_batch_does_not_delete_files(client, create_certificate):
    files = [upload(client, name, b"keep") for name in ("a.pdf", "b.pdf")]
    parent = create_certificate("P", attachments=files)
    result = client.post("/api/certificates/batch-delete", json={"ids": [parent, parent + 1]})
    assert result.status_code == 400
    assert len(get_item(client, "certificates", parent)["attachments"]) == 2
    assert all(content(client, file).content == b"keep" for file in files)


def test_preview_and_content_resolve_original_names_and_owners(client, create_certificate):
    files = [upload(client, "blob.bin", name.encode()) for name in ("txt", "pdf", "png", "review", "rule")]
    for file, name in zip(files, ["note.txt", "second.pdf", "third.png", "review.pdf", "rule.pdf"]):
        file["file_name"] = name
    cert = create_certificate("C", name="证书甲", attachments=files[:3])
    review = client.post("/api/annual-reviews", json=review_body(cert, files[3])).json()
    reg = client.post("/api/regulations", json=regulation_body(files[4])).json()
    assert client.get("/api/attachments/preview", params={"file_path": files[0]["file_path"]}).status_code == 415
    for file, kind, owner, name in [
        (files[1], "certificate", cert, "证书甲"), (files[2], "certificate", cert, "证书甲"),
        (files[3], "annual_review", review, "证书甲"), (files[4], "regulation", reg, "R100"),
    ]:
        preview = client.get("/api/attachments/preview", params={"file_path": file["file_path"]})
        assert preview.status_code == 200
        assert preview.headers["content-type"] in ("application/pdf", "image/png")
        assert unquote(preview.headers["content-disposition"]).endswith(file["file_name"])
        assert unquote(content(client, file).headers["content-disposition"]).endswith(file["file_name"])
        log = client.get("/api/operation-logs?action=preview").json()[0]
        assert (log["target_kind"], log["target_id"], log["target_name"], log["detail"]) == (
            kind, owner, name, file["file_name"],
        )


def test_bundle_files_and_list_keep_all_names(client, create_certificate):
    files = [upload(client, "same.pdf", data) for data in (b"one", b"two")]
    whole = create_certificate("WHOLE", "整机证书", attachments=files)
    part = create_certificate("PART", attachments=files[::-1])
    assert client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": [part]}).status_code == 200
    response = client.get(f"/api/exports/bundles/{whole}")
    report = report_of(response)
    assert report["attachments_exported"] == 4 and report["certificates_without_attachments"] == 0
    assert report["missing_files"] == []
    listing = rows_of(client.get(f"/api/exports/bundles/{whole}?mode=list").content)
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert len(set(archive.namelist())) == 5
        for index, row in enumerate(rows_of(archive.read("证书清单.csv"))):
            assert row["原附件文件名"] == listing[index]["原附件文件名"] == "same.pdf; same.pdf"
            paths = row["附件相对路径"].split("; ")
            assert [archive.read(path) for path in paths] == ([b"two", b"one"] if index else [b"one", b"two"])
    empty = create_certificate("EMPTY")
    assert client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": [part, empty]}).status_code == 200
    assert report_of(client.get(f"/api/exports/bundles/{whole}"))["missing_files"] == ["EMPTY"]


def test_package_round_trip_preserves_order_names_and_shared_files(client, create_certificate):
    a, b, c, d = [upload(client, f"{name}.pdf", name.encode()) for name in "abcd"]
    cert = create_certificate("C", attachments=[a, b])
    reg = client.post("/api/regulations", json=regulation_body(c, dict(b, file_name="copy.pdf"))).json()
    assert client.post("/api/annual-reviews", json=review_body(cert, d, b)).status_code == 200
    response = client.post("/api/exports/selection", json={"certificate_ids": [cert], "regulation_ids": [reg]})
    assert report_of(response)["attachments_exported"] == 4
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        assert len(archive.namelist()) == 5
        for field in ("certificates", "regulations", "annual_review_records"):
            item = manifest[field][0]
            assert len(item["attachments"]) == 2
            for file in item["attachments"]:
                assert "attachments/" + file["file_path"] in archive.namelist()
            if field != "annual_review_records":
                assert item["file_path"] == item["attachments"][0]["file_path"]
                assert item["file_name"] == item["attachments"][0]["file_name"]
    assert client.delete(f"/api/certificates/{cert}").status_code == 200
    assert content(client, b).content == b"b"
    assert client.delete(f"/api/regulations/{reg}").status_code == 200
    imported = client.post("/api/imports/selection", files={"file": ("roundtrip.tcbackup", response.content)})
    assert imported.status_code == 200, imported.text
    assert imported.json()["attachments_imported"] == 4
    shared = set()
    for route, names, data in [
        ("certificates", ["a.pdf", "b.pdf"], [b"a", b"b"]),
        ("regulations", ["c.pdf", "copy.pdf"], [b"c", b"b"]),
        ("annual-reviews", ["d.pdf", "b.pdf"], [b"d", b"b"]),
    ]:
        files = client.get(f"/api/{route}").json()[0]["attachments"]
        assert [file["file_name"] for file in files] == names
        assert [content(client, file).content for file in files] == data
        shared.add(files[1]["file_path"])
    assert len(shared) == 1


def test_legacy_package_single_files(client):
    manifest = {
        "format_version": 1,
        "certificate_types": [{"id": 1, "name": "legacy"}],
        "certificates": [dict(id=2, name="C", number="C", type_id=1, file_path="c.pdf", file_name="cert.pdf")],
        "regulations": [dict(title="R", region="EU", category="A", file_path="r.pdf")],
        "attachments": [
            dict(file_path="c.pdf", entry_path="attachments/c.pdf"),
            dict(file_path="r.pdf", entry_path="attachments/r.pdf", file_name="rule.pdf"),
        ],
    }
    response = import_package(client, manifest, {"attachments/c.pdf": b"cert", "attachments/r.pdf": b"rule"})
    assert response.status_code == 200, response.text
    for route, name in [("certificates", "cert"), ("regulations", "rule")]:
        item = client.get(f"/api/{route}").json()[0]
        assert len(item["attachments"]) == 1
        file = item["attachments"][0]
        assert file["file_name"] == item["file_name"] == name + ".pdf"
        assert file["file_path"] == item["file_path"]
        assert content(client, file).content == name.encode()
