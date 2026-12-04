"""操作日志与导入者信息（反馈表第 3 条）及在线预览（第 5 条）后端行为。"""


def _upload(client, name="scan.pdf", data=b"%PDF-1.4 fake", content_type="application/pdf"):
    response = client.post("/api/attachments", files={"file": (name, data, content_type)})
    assert response.status_code == 200, response.text
    return response.json()["file_path"]


def test_certificate_creator_and_upload_log(client, create_certificate):
    cert_id = create_certificate("E1*168*00")
    item = next(c for c in client.get("/api/certificates").json() if c["id"] == cert_id)
    assert item["created_by_name"] == "开发管理员"
    assert item["created_by_username"] == "dev_admin"
    assert item["created_at"]
    logs = client.get("/api/operation-logs").json()
    assert logs[0]["action"] == "upload"
    assert logs[0]["target_kind"] == "certificate"
    assert logs[0]["target_id"] == cert_id
    assert logs[0]["name"] == "开发管理员"
    assert logs[0]["created_at"]


def test_download_and_preview_logged(client, create_certificate):
    key = _upload(client)
    cert_id = create_certificate("E1*168*01", file_path=key, file_name="scan.pdf")
    response = client.get(f"/api/attachments/record?kind=certificate&record_id={cert_id}")
    assert response.status_code == 200
    preview = client.get(f"/api/attachments/preview?file_path={key}")
    assert preview.status_code == 200
    assert preview.headers["content-type"].startswith("application/pdf")
    assert "inline" in preview.headers["content-disposition"]
    actions = [(log["action"], log["target_id"]) for log in client.get("/api/operation-logs").json()]
    assert ("download", cert_id) in actions
    assert ("preview", cert_id) in actions


def test_preview_rejects_unsupported_format(client, create_certificate):
    key = _upload(client, name="note.txt", data=b"hello", content_type="text/plain")
    create_certificate("E1*168*02", file_path=key, file_name="note.txt")
    response = client.get(f"/api/attachments/preview?file_path={key}")
    assert response.status_code == 415
    assert not any(log["action"] == "preview" for log in client.get("/api/operation-logs").json())


def test_attachment_replace_logged(client, create_certificate):
    first = _upload(client, name="old.pdf")
    second = _upload(client, name="new.pdf")
    cert_id = create_certificate("E1*168*04", file_path=first, file_name="old.pdf")
    payload = dict(name="E1*168*04", number="E1*168*04", type_id=client.get("/api/certificates").json()[0]["type_id"],
                   category="零部件证书", file_path=second, file_name="new.pdf")
    assert client.put(f"/api/certificates/{cert_id}", json=payload).status_code == 200
    logs = client.get("/api/operation-logs?action=upload").json()
    assert any(log["detail"] == "更新附件" and log["target_id"] == cert_id for log in logs)


def test_delete_logged_and_action_filter(client, create_certificate):
    cert_id = create_certificate("E1*168*03")
    assert client.delete(f"/api/certificates/{cert_id}").status_code == 200
    logs = client.get("/api/operation-logs?action=delete").json()
    assert logs and logs[0]["target_id"] == cert_id
    assert logs[0]["target_name"] == "E1*168*03"
    uploads = client.get("/api/operation-logs?action=upload").json()
    assert uploads and all(log["action"] == "upload" for log in uploads)


def test_regulation_creator_and_logs(client):
    payload = dict(title="UNECE R168", region="欧盟", category="整车", file_path=None, file_name=None, description=None)
    response = client.post("/api/regulations", json=payload)
    assert response.status_code == 200, response.text
    reg_id = response.json()
    item = next(r for r in client.get("/api/regulations").json() if r["id"] == reg_id)
    assert item["created_by_name"] == "开发管理员"
    assert client.delete(f"/api/regulations/{reg_id}").status_code == 200
    logs = client.get("/api/operation-logs").json()
    assert any(log["action"] == "delete" and log["target_kind"] == "regulation" and log["target_id"] == reg_id for log in logs)
    assert any(log["action"] == "upload" and log["target_kind"] == "regulation" and log["target_id"] == reg_id for log in logs)