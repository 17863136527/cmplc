"""Operation audit logs for certificate/regulation uploads, deletes, downloads and previews."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.entities import OperationLog
from services.records import stamp

# 操作类型：上传/删除/下载/在线预览
ACTION_UPLOAD = "upload"
ACTION_DELETE = "delete"
ACTION_DOWNLOAD = "download"
ACTION_PREVIEW = "preview"


def operator_fields(user: dict | None) -> dict:
    user = user or {}
    return {
        "user_id": str(user.get("user_id") or "")[:64] or None,
        "username": (user.get("username") or "")[:128] or None,
        "name": (user.get("name") or "")[:128] or None,
    }


async def log_operation(
    session: AsyncSession,
    user: dict | None,
    action: str,
    target_kind: str,
    target_id: int | None = None,
    target_name: str | None = None,
    detail: str | None = None,
) -> None:
    session.add(
        OperationLog(
            action=action,
            target_kind=target_kind,
            target_id=target_id,
            target_name=(target_name or "")[:255] or None,
            detail=(detail or "")[:512] or None,
            **operator_fields(user),
        )
    )
    await session.flush()


async def list_operation_logs(session: AsyncSession, action: str | None = None, limit: int = 200) -> list[OperationLog]:
    query = select(OperationLog).order_by(OperationLog.id.desc()).limit(limit)
    if action:
        query = query.where(OperationLog.action == action)
    result = await session.scalars(query)
    return list(result)


def operation_log_dict(item: OperationLog) -> dict:
    return {
        "id": item.id,
        "user_id": item.user_id,
        "username": item.username,
        "name": item.name,
        "action": item.action,
        "target_kind": item.target_kind,
        "target_id": item.target_id,
        "target_name": item.target_name,
        "detail": item.detail,
        "created_at": stamp(item.created_at),
    }