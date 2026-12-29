import logging
from typing import Any

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import jwt
from jose.exceptions import ExpiredSignatureError, JWTError

from core.config import settings
from services.prt_user_service import UserServiceError, prt_user_service

logger = logging.getLogger(__name__)

AUTH_COOKIE_NAME = "toolchain_rdp_token"
ADMIN_ROLE = "cmplc-admin"
READER_ROLE = "cmplc-user"
security = HTTPBearer(auto_error=False)


def _role_keys(user: dict[str, Any]) -> set[str]:
    keys: set[str] = set()
    for item in user.get("roles") or []:
        key = item.get("key") if isinstance(item, dict) else item
        key = str(key or "").strip().lower()
        if key:
            keys.add(key)
    return keys


def is_editor(user: dict[str, Any]) -> bool:
    return ADMIN_ROLE in _role_keys(user)


def is_member(user: dict[str, Any]) -> bool:
    keys = _role_keys(user)
    return ADMIN_ROLE in keys or READER_ROLE in keys


def _dev_mock_user() -> dict[str, Any]:
    is_admin = settings.DEV_BYPASS_ROLE.strip().lower() != "reader"
    role = ADMIN_ROLE if is_admin else READER_ROLE
    return {
        "user_id": "dev-user-001",
        "id": "dev-user-001",
        "username": "dev_admin" if is_admin else "dev_reader",
        "name": "开发管理员" if is_admin else "开发只读用户",
        "department": "本地开发",
        "roles": [{"key": role, "name": "农机认证法规系统管理员" if is_admin else "农机认证法规系统只读用户"}],
    }


def _extract_access_token(request: Request, credentials: HTTPAuthorizationCredentials | None) -> str | None:
    if credentials and credentials.credentials:
        return credentials.credentials
    auth_header = request.headers.get("authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        if token:
            return token
    for header_name in ("x-access-token", "x-auth-token", "token"):
        value = request.headers.get(header_name)
        if value and value.strip():
            return value.strip()
    cookie_token = request.cookies.get(AUTH_COOKIE_NAME)
    if cookie_token and cookie_token.strip():
        return cookie_token.strip()
    return None


def _verify_token(token: str) -> dict[str, Any]:
    if not settings.JWT_PUBLIC_KEY:
        raise HTTPException(status_code=500, detail="JWT 公钥未配置")
    try:
        payload = jwt.decode(
            token,
            settings.JWT_PUBLIC_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"verify_signature": True, "verify_exp": True, "verify_iss": False, "verify_aud": False},
        )
    except ExpiredSignatureError as exc:
        raise HTTPException(status_code=401, detail="Token has expired") from exc
    except JWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid token: {exc}") from exc
    if "user_id" not in payload:
        raise HTTPException(status_code=401, detail="Token 缺少 user_id")
    return payload


def _forward_headers(request: Request, token: str) -> dict[str, str]:
    forwarded: dict[str, str] = {}
    for header_name in ("authorization", "cookie", "x-access-token", "x-auth-token", "token"):
        value = request.headers.get(header_name)
        if value:
            forwarded[header_name] = value
    if "authorization" not in forwarded:
        forwarded["authorization"] = f"Bearer {token}"
    return forwarded


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict[str, Any]:
    if settings.DEBUG and settings.DEV_BYPASS_AUTH:
        return _dev_mock_user()

    token = _extract_access_token(request, credentials)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated", headers={"WWW-Authenticate": "Bearer"})

    payload = _verify_token(token)
    user_id = payload.get("user_id")
    try:
        detail = await prt_user_service.get_user_info(
            user_id,
            authorization=f"Bearer {token}",
            forwarded_headers=_forward_headers(request, token),
        )
    except UserServiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    roles = detail.get("roles")
    if not isinstance(roles, list):
        raise HTTPException(status_code=503, detail="门户 integration_detail 未返回 roles")
    user = {
        "user_id": str(user_id),
        "id": detail.get("id"),
        "username": detail.get("username"),
        "name": detail.get("name"),
        "department": detail.get("department") or "",
        "roles": roles,
    }
    if not is_member(user):
        raise HTTPException(status_code=403, detail=f"当前账号没有本系统访问权限，请找管理员分配 {READER_ROLE}（只读）或 {ADMIN_ROLE}（可编辑）角色")
    return user


async def require_editor(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if not is_editor(user):
        raise HTTPException(status_code=403, detail=f"当前账号只有查看权限（{READER_ROLE}），修改数据需要 {ADMIN_ROLE} 角色")
    return user
