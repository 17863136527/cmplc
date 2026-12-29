import asyncio
import types

import pytest
from fastapi import HTTPException

from core.config import settings
from core import security
from core.security import is_editor, is_member, require_editor


def _user(*keys):
    return {"user_id": "u1", "roles": [{"key": key} for key in keys]}


def test_role_keys_accept_strings_and_dicts():
    assert is_member({"roles": ["cmplc-user"]}) is True
    assert is_member({"roles": [{"key": "CMPLC-USER"}]}) is True
    assert is_member({"roles": [{"key": " cmplc-admin "}]}) is True
    assert is_member({"roles": []}) is False
    assert is_member({}) is False
    assert is_member({"roles": "cmplc-user"}) is False


def test_reader_is_member_but_not_editor():
    user = _user("cmplc-user")
    assert is_member(user) is True
    assert is_editor(user) is False


def test_admin_can_edit():
    user = _user("cmplc-admin")
    assert is_member(user) is True
    assert is_editor(user) is True


def test_unknown_role_is_rejected():
    assert is_member(_user("some-other-system-role")) is False


def test_require_editor_blocks_reader():
    with pytest.raises(HTTPException) as error:
        asyncio.run(require_editor(_user("cmplc-user")))
    assert error.value.status_code == 403
    assert "cmplc-admin" in error.value.detail


def _fake_request():
    return types.SimpleNamespace(headers={}, cookies={})


def _call_get_current_user(monkeypatch, roles, token_user="u1"):
    monkeypatch.setattr(settings, "DEV_BYPASS_AUTH", False)
    monkeypatch.setattr(settings, "JWT_PUBLIC_KEY", "test-public-key")
    monkeypatch.setattr(security, "_verify_token", lambda token: {"user_id": token_user})

    async def fake_get_user_info(user_id, authorization=None, forwarded_headers=None):
        return {"id": token_user, "username": "tester", "name": "测试用户", "department": "", "roles": roles}

    monkeypatch.setattr(security.prt_user_service, "get_user_info", fake_get_user_info)
    return asyncio.run(security.get_current_user(_fake_request(), types.SimpleNamespace(credentials="token")))


def test_no_role_user_gets_403_on_everything(monkeypatch):
    with pytest.raises(HTTPException) as error:
        _call_get_current_user(monkeypatch, roles=[])
    assert error.value.status_code == 403
    assert "cmplc-user" in error.value.detail


def test_reader_role_passes_access_gate(monkeypatch):
    user = _call_get_current_user(monkeypatch, roles=[{"key": "cmplc-user"}])
    assert user["user_id"] == "u1"
    assert is_editor(user) is False


def test_reader_can_read_but_not_write(client, monkeypatch):
    monkeypatch.setattr(settings, "DEV_BYPASS_ROLE", "reader")
    assert client.get("/api/certificate-types").status_code == 200
    assert client.get("/api/me").json()["can_edit"] is False
    response = client.post("/api/certificates", json={"name": "x", "number": "x", "type_id": 1})
    assert response.status_code == 403
    assert "cmplc-admin" in response.json()["detail"]
