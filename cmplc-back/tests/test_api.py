from fastapi.testclient import TestClient

from core.security import get_current_user
from main import app
from services.numbers import normalize_certificate_number, similarity_key


def test_number_normalization():
    assert normalize_certificate_number(" AB-１２ ") == "ab-12"
    assert similarity_key("AB-12") == similarity_key("ab12")
    assert similarity_key("AB-12") != normalize_certificate_number("AB-12")


def test_reader_cannot_write_and_admin_can_create():
    with TestClient(app) as client:
        me = client.get("/api/me")
        assert me.status_code == 200
        assert me.json()["can_edit"] is True
        types = client.get("/api/certificate-types").json()
        emark = next(item for item in types if item["name"] == "欧盟emark认证")
        created = client.post(
            "/api/certificates",
            json={
                "name": "整机样本",
                "number": "E-001",
                "type_id": emark["id"],
                "category": "整机证书",
                "business_type": "拖拉机",
                "issue_date": "2024-01-31",
                "expiry_date": None,
                "annual_review_policy": "inherit",
                "model_type": "T1",
                "model_variant": "V1",
            },
        )
        assert created.status_code == 200, created.text
        certificate_id = created.json()

        app.dependency_overrides[get_current_user] = lambda: {
            "user_id": "2",
            "username": "reader",
            "name": "只读",
            "roles": [],
        }
        denied = client.post(
            "/api/regulations",
            json={"title": "法规", "region": "欧盟", "category": "整车", "description": None},
        )
        assert denied.status_code == 403
        listed = client.get("/api/certificates")
        assert listed.status_code == 200
        assert listed.json()[0]["id"] == certificate_id
        app.dependency_overrides.clear()
