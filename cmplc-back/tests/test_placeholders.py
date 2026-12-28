import csv
import io
import json
import zipfile

import pytest


def rows_of(raw: bytes) -> list[dict[str, str]]:
    assert raw.startswith(b"\xef\xbb\xbf")
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def test_emark_whole_links_auto_create_placeholders_and_link_existing(client, create_certificate):
    whole = create_certificate("W-EMARK-01", "整机证书", name="P7000 整机", platform="P1000,P2000", business_type="拖拉机")
    existing_part = create_certificate("E24-EXIST-01", "零部件证书", name="既有座椅", component_type="座椅")

    response = client.put(
        f"/api/certificates/{whole}/links",
        json={
            "component_certificate_ids": [],
            "placeholder_components": [
                {"number": " e24-exist-01 ", "component_type": "灯具"},
                {"number": "E24-NEW-01", "component_type": "灯具"},
                {"number": "E24-NEW-02", "component_type": None},
                {"number": "e24-new-01", "component_type": "玻璃"},
            ],
        },
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert len(result["linked_existing"]) == 1
    assert result["linked_existing"][0]["id"] == existing_part
    assert len(result["created_placeholders"]) == 2

    certs = {item["number"]: item for item in client.get("/api/certificates").json()}
    p1 = certs["E24-NEW-01"]
    p2 = certs["E24-NEW-02"]
    assert p1["is_placeholder"] is True
    assert p1["name"] == "灯具（E24-NEW-01）"
    assert p1["component_type"] == "灯具"
    assert p1["category"] == "零部件证书"
    assert p1["business_type"] == "拖拉机"
    assert p1["platform"] == "P1000,P2000"
    assert p2["is_placeholder"] is True
    assert p2["name"] == "待补充证书（E24-NEW-02）"
    assert p2["component_type"] is None

    links = client.get("/api/certificate-links").json()
    linked_ids = {item["component_certificate_id"] for item in links if item["whole_certificate_id"] == whole}
    assert linked_ids == {existing_part, p1["id"], p2["id"]}

    # number-check returns placeholder metadata and parent whole info
    check = client.get("/api/certificates/number-check", params={"number": "e24-new-01"}).json()
    assert len(check["exact_matches"]) == 1
    match = check["exact_matches"][0]
    assert match["is_placeholder"] is True
    assert match["parent_whole_ids"] == [whole]
    assert match["parent_whole_names"] == ["P7000 整机"]


@pytest.mark.parametrize("name, category, role, expected_kind, expected_role", [
    ("欧洲CE认证", "整车认证", None, "", None),
    ("俄罗斯CU认证", "自定义整机", "whole", "eac", "component"),
    ("整机COC文件", "", None, "emark", None),
])
def test_whole_creates_and_completes_linked_part(client, create_certificate, name, category, role, expected_kind, expected_role):
    types = client.get("/api/certificate-types").json()
    parent_type = next(item for item in types if item["name"] == name)
    whole = create_certificate("WHOLE", category, type_id=parent_type["id"], certificate_role=role,
                               platform="P1000", business_type="收获机")
    response = client.put(f"/api/certificates/{whole}/links", json={
        "placeholder_components": [{"number": "NEW-PART", "component_type": " 座椅 "}],
    })
    assert response.status_code == 200, response.text
    part_id = response.json()["created_placeholders"][0]["id"]
    part = next(item for item in client.get("/api/certificates").json() if item["id"] == part_id)
    assert part["is_placeholder"] and part["category"] == "零部件证书"
    assert part["type_kind"] == expected_kind
    if parent_type["kind"] != "coc":
        assert part["type_id"] == parent_type["id"]
    assert part["certificate_role"] == expected_role
    assert part["component_type"] == "座椅"
    assert (part["platform"], part["business_type"]) == ("P1000", "收获机")
    assert part["issue_date"] is None and part["expiry_date"] is None
    assert part["annual_review_policy"] == "inherit"
    part.update(name="正式座椅", is_placeholder=False)
    response = client.put(f"/api/certificates/{part_id}", json=part)
    assert response.status_code == 200, response.text
    updated = next(item for item in client.get("/api/certificates").json() if item["id"] == part_id)
    assert not updated["is_placeholder"]
    assert client.get("/api/certificate-links").json() == [
        {"whole_certificate_id": whole, "component_certificate_id": part_id}
    ]


@pytest.mark.parametrize("only_coc", [True, False])
def test_coc_fallback_without_emark(client, create_certificate, only_coc):
    types = client.get("/api/certificate-types").json()
    coc = next(item for item in types if item["kind"] == "coc")
    whole = create_certificate("COC", "", type_id=coc["id"])
    for item in types:
        if item["kind"] == "emark" or (only_coc and item["kind"] != "coc"):
            assert client.delete(f"/api/certificate-types/{item['id']}").status_code == 200
    response = client.put(f"/api/certificates/{whole}/links", json={"placeholder_components": [{"number": "PART"}]})
    if only_coc:
        assert response.status_code == 400
        assert response.json()["detail"] == "缺少可用于占位证书的非COC证书类型。"
    else:
        assert response.status_code == 200, response.text
        part = next(item for item in client.get("/api/certificates").json() if item["number"] == "PART")
        assert (part["type_kind"], part["certificate_role"]) == ("eac", "component")


@pytest.mark.parametrize("rating", [None, ""])
def test_emark_tire_rating_optional(client, create_certificate, rating):
    create_certificate("TIRE", tire_code="35580D20", tire_ply_rating=rating)
    tire = client.get("/api/certificates").json()[0]
    assert tire["tire_ply_rating"] is None
    tire.pop("tire_code")
    tire["number"] = "NO-CODE"
    response = client.post("/api/certificates", json=tire)
    assert response.status_code == 400
    assert response.json()["detail"] == "新建欧盟emark轮胎证书时，轮胎代号为必填项。"


def test_complete_tire_placeholder_without_rating(client, create_certificate):
    whole = create_certificate("WHOLE", "整机证书")
    response = client.put(f"/api/certificates/{whole}/links", json={
        "placeholder_components": [{"number": "TIRE", "component_type": "轮胎"}],
    })
    part_id = response.json()["created_placeholders"][0]["id"]
    part = next(item for item in client.get("/api/certificates").json() if item["id"] == part_id)
    part.update(is_placeholder=False, tire_ply_rating="", tire_code="35580D20")
    response = client.put(f"/api/certificates/{part_id}", json=part)
    assert response.status_code == 200, response.text
    updated = next(item for item in client.get("/api/certificates").json() if item["id"] == part_id)
    assert not updated["is_placeholder"] and updated["tire_ply_rating"] is None


def test_whole_number_target_rejected(client, create_certificate):
    emark_whole = create_certificate("W-EMARK-02", "整机证书")
    another_whole = create_certificate("W-EMARK-03", "整机证书")
    bad_target = client.put(
        f"/api/certificates/{emark_whole}/links",
        json={"component_certificate_ids": [], "placeholder_components": [{"number": "W-EMARK-03"}]},
    )
    assert bad_target.status_code == 400
    assert another_whole


def test_completing_placeholder_enforces_required_fields_and_preserves_links(client, create_certificate):
    whole = create_certificate("W-COMP-01", "整机证书", name="测试整机")
    client.put(
        f"/api/certificates/{whole}/links",
        json={"component_certificate_ids": [], "placeholder_components": [{"number": "E24-LAMP-01", "component_type": "灯具"}]},
    )
    placeholder = next(item for item in client.get("/api/certificates").json() if item["number"] == "E24-LAMP-01")
    assert placeholder["is_placeholder"] is True

    # Missing component_detail for 灯具 should be rejected on completion
    incomplete = client.put(
        f"/api/certificates/{placeholder['id']}",
        json={
            "name": "正式前照灯",
            "number": "E24-LAMP-01",
            "type_id": placeholder["type_id"],
            "category": "零部件证书",
            "business_type": "拖拉机",
            "component_type": "灯具",
            "component_detail": "",
            "issue_date": "2025-01-01",
            "expiry_date": None,
            "annual_review_policy": "inherit",
            "is_placeholder": False,
        },
    )
    assert incomplete.status_code == 400

    # Complete with all required fields
    completed = client.put(
        f"/api/certificates/{placeholder['id']}",
        json={
            "name": "正式前照灯",
            "number": "E24-LAMP-01",
            "type_id": placeholder["type_id"],
            "category": "零部件证书",
            "business_type": "拖拉机",
            "component_type": "灯具",
            "component_detail": "前照灯",
            "issue_date": "2025-01-01",
            "expiry_date": "2030-01-01",
            "annual_review_policy": "inherit",
            "is_placeholder": False,
        },
    )
    assert completed.status_code == 200, completed.text
    updated = next(item for item in client.get("/api/certificates").json() if item["id"] == placeholder["id"])
    assert updated["is_placeholder"] is False
    assert updated["name"] == "正式前照灯"
    assert updated["component_detail"] == "前照灯"

    # Link to whole certificate is preserved
    links = client.get("/api/certificate-links").json()
    assert any(link["whole_certificate_id"] == whole and link["component_certificate_id"] == placeholder["id"] for link in links)


def test_unlink_keeps_placeholder_and_csv_exports_mark_placeholder(client, create_certificate):
    whole = create_certificate("W-EXP-01", "整机证书", name="导出整机")
    client.put(
        f"/api/certificates/{whole}/links",
        json={"component_certificate_ids": [], "placeholder_components": [{"number": "E24-PH-CSV", "component_type": "玻璃"}]},
    )
    placeholder = next(item for item in client.get("/api/certificates").json() if item["number"] == "E24-PH-CSV")

    # Ledger CSV marks placeholder as 待补充
    ledger = client.post("/api/exports/ledger", json={"ids": [whole, placeholder["id"]]})
    assert ledger.status_code == 200
    ledger_rows = rows_of(ledger.content)
    assert ledger_rows[1]["到期状态"] == "待补充"

    # Bundle list & files modes mark placeholder as 待补充
    bundle_list = client.get(f"/api/exports/bundles/{whole}", params={"mode": "list"})
    assert bundle_list.status_code == 200
    assert rows_of(bundle_list.content)[1]["附件情况"] == "待补充"

    bundle_zip = client.get(f"/api/exports/bundles/{whole}", params={"mode": "files"})
    assert bundle_zip.status_code == 200
    with zipfile.ZipFile(io.BytesIO(bundle_zip.content)) as archive:
        assert rows_of(archive.read("证书清单.csv"))[1]["附件情况"] == "待补充"

    # Unlinking from whole keeps placeholder record intact
    assert client.put(f"/api/certificates/{whole}/links", json={"component_certificate_ids": []}).status_code == 200
    assert any(item["id"] == placeholder["id"] for item in client.get("/api/certificates").json())


def test_share_package_import_upgrades_local_placeholder_and_preserves_links(client, create_certificate):
    whole = create_certificate("W-PKG-01", "整机证书", name="整机甲")
    client.put(
        f"/api/certificates/{whole}/links",
        json={"component_certificate_ids": [], "placeholder_components": [{"number": "E24-PKG-PART", "component_type": "座椅"}]},
    )
    placeholder = next(item for item in client.get("/api/certificates").json() if item["number"] == "E24-PKG-PART")
    assert placeholder["is_placeholder"] is True

    manifest = {
        "format_version": 1,
        "certificate_types": [{"id": 1, "name": "欧盟emark认证", "kind": "emark", "reminder_days": 90}],
        "certificates": [
            {
                "id": 99,
                "name": "正式驾驶员座椅证书",
                "number": "e24-pkg-part",
                "type_id": 1,
                "category": "零部件证书",
                "business_type": "拖拉机",
                "component_type": "座椅",
                "manufacturer": "座椅大厂",
                "issue_date": "2025-02-01",
                "expiry_date": "2030-02-01",
                "annual_review_policy": "inherit",
                "file_path": "seat.pdf",
                "file_name": "seat.pdf",
                "is_placeholder": False,
            }
        ],
        "regulations": [],
        "attachments": [{"file_path": "seat.pdf", "file_name": "seat.pdf", "entry_path": "attachments/seat.pdf"}],
        "certificate_links": [],
        "tire_pairings": [],
        "annual_review_records": [],
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
        archive.writestr("attachments/seat.pdf", b"seat-pdf-content")

    imported = client.post("/api/imports/selection", files={"file": ("upgrade.tcbackup", buffer.getvalue())})
    assert imported.status_code == 200, imported.text
    report = imported.json()
    assert report["certificates_imported"] == 1
    assert report["certificates_skipped"] == 0
    assert report["attachments_imported"] == 1

    upgraded = next(item for item in client.get("/api/certificates").json() if item["id"] == placeholder["id"])
    assert upgraded["is_placeholder"] is False
    assert upgraded["name"] == "正式驾驶员座椅证书"
    assert upgraded["manufacturer"] == "座椅大厂"
    assert upgraded["file_name"] == "seat.pdf"
    assert upgraded["attachments"][0]["file_path"] == upgraded["file_path"]
    links = client.get("/api/certificate-links").json()
    assert any(link["whole_certificate_id"] == whole and link["component_certificate_id"] == placeholder["id"] for link in links)
