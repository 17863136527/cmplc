import asyncio
import logging
import time
from typing import Any
from urllib.parse import quote

import httpx

from core.config import settings

logger = logging.getLogger(__name__)

DETAIL_PATH = "/system/user/integration_detail/{id}/"


class UserServiceError(Exception):
    pass


def _department_label(data: dict[str, Any]) -> str:
    dept_info = data.get("dept_info")
    if isinstance(dept_info, dict):
        path = dept_info.get("dept_path")
        if isinstance(path, str) and path.strip():
            return path.replace("/", " / ").strip()
        names = dept_info.get("dept_path_names")
        if isinstance(names, list):
            parts = [str(item).strip() for item in names if str(item).strip()]
            if parts:
                return " / ".join(parts)
        name = dept_info.get("dept_name")
        if isinstance(name, str) and name.strip():
            return name.strip()
    department = data.get("department")
    if isinstance(department, str):
        return department.strip()
    return ""


class PrtUserService:
    def __init__(self):
        self._cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._inflight: dict[str, asyncio.Task] = {}

    def _url(self, user_id: str) -> str:
        base_url = str(settings.USER_BASE_URL or settings.BASE_URL or "").strip().rstrip("/")
        if not base_url:
            raise UserServiceError("USER_BASE_URL / BASE_URL 未配置，无法调用用户接口")
        prefix = str(settings.USER_API_PREFIX or "").strip().strip("/")
        prefix_part = f"/{prefix}" if prefix else ""
        return f"{base_url}{prefix_part}{DETAIL_PATH.format(id=quote(user_id, safe=''))}"

    async def get_user_info(
        self,
        user_id: str | int,
        authorization: str | None = None,
        forwarded_headers: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        normalized_id = str(user_id or "").strip()
        if not normalized_id:
            raise UserServiceError("user_id 不能为空")
        cached = self._cache.get(normalized_id)
        if cached and cached[0] > time.time():
            return cached[1]
        inflight = self._inflight.get(normalized_id)
        if inflight is not None:
            return await inflight
        task = asyncio.create_task(self._fetch(normalized_id, authorization, forwarded_headers))
        self._inflight[normalized_id] = task
        try:
            return await task
        finally:
            self._inflight.pop(normalized_id, None)

    async def _fetch(
        self,
        user_id: str,
        authorization: str | None,
        forwarded_headers: dict[str, str] | None,
    ) -> dict[str, Any]:
        headers = {"Accept": "application/json"}
        if forwarded_headers:
            for key, value in forwarded_headers.items():
                if key.lower() != "host" and value:
                    headers[key] = value
        if not any(key.lower() == "authorization" for key in headers) and authorization:
            headers["Authorization"] = authorization
        try:
            async with httpx.AsyncClient(timeout=5.0, verify=True) as client:
                response = await client.get(self._url(user_id), headers=headers)
        except httpx.HTTPError as exc:
            raise UserServiceError(f"调用门户用户接口失败: {exc}") from exc
        if response.status_code >= 400:
            raise UserServiceError(f"门户用户接口返回 {response.status_code}")
        payload = response.json()
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict):
            code = payload.get("code") if isinstance(payload, dict) else None
            message = str(payload.get("message") or payload.get("msg") or "").strip() if isinstance(payload, dict) else ""
            detail = f"门户用户接口返回错误码 {code}" + (f": {message}" if message else "")
            raise UserServiceError(detail)
        roles = data.get("roles")
        if not isinstance(roles, list):
            raise UserServiceError("integration_detail 响应 data.roles 必须是数组")
        result = {
            "id": str(data.get("id") or user_id),
            "username": data.get("username"),
            "name": data.get("name"),
            "department": _department_label(data),
            "roles": [item for item in roles if isinstance(item, dict)],
        }
        ttl = max(0, int(settings.USER_CACHE_TTL_SECONDS or 0))
        if ttl:
            self._cache[user_id] = (time.time() + ttl, result)
        return result


prt_user_service = PrtUserService()
logger.debug("prt user service ready")
