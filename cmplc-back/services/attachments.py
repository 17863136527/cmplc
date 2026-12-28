from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from models.entities import AnnualReviewRecord, Attachment, Certificate, RecordAttachment, Regulation
from services.storage import storage


async def register_attachment(session: AsyncSession, key: str) -> None:
    storage.validate_key(key)
    if await session.get(Attachment, key) is None:
        session.add(Attachment(key=key))
        await session.flush()


def register_attachment_sync(session: Session, key: str) -> None:
    storage.validate_key(key)
    if session.get(Attachment, key) is None:
        session.add(Attachment(key=key))
        session.flush()


async def require_attachment(session: AsyncSession, key: str | None) -> None:
    if key is None:
        return
    storage.validate_key(key)
    if await session.get(Attachment, key) is None:
        raise ValueError("附件尚未登记，请重新上传。")


def parse_attachments(payload: dict, *, legacy: bool = True) -> list[tuple[str, str]] | None:
    """None means the caller omitted attachments. An empty list explicitly clears them."""
    if "attachments" in payload:
        values = payload["attachments"]
    elif legacy and "file_path" in payload:
        values = [] if payload["file_path"] in (None, "") else [payload]
    else:
        return None
    if not isinstance(values, list):
        raise ValueError("attachments 必须是附件列表。")
    files = {}
    for index, value in enumerate(values, 1):
        if not isinstance(value, dict):
            raise ValueError(f"第 {index} 个附件格式无效。")
        path = value.get("file_path")
        name = value.get("file_name")
        if not isinstance(path, str) or not path.strip():
            raise ValueError(f"第 {index} 个附件的 file_path 不能为空。")
        if name is not None and not isinstance(name, str):
            raise ValueError(f"第 {index} 个附件的 file_name 必须是文本。")
        files.setdefault(path, (name or "").strip() or path.rsplit("/", 1)[-1])
    return list(files.items())


async def load_attachments(
    session: AsyncSession, kind: str, records: Sequence[Certificate | Regulation | AnnualReviewRecord],
) -> dict[int, list[RecordAttachment]]:
    """Batch load one entity type, falling back to legacy columns only for records without rows."""
    grouped: dict[int, list[RecordAttachment]] = {item.id: [] for item in records}
    if not grouped:
        return grouped
    rows = await session.scalars(
        select(RecordAttachment)
        .where(RecordAttachment.entity_type == kind, RecordAttachment.entity_id.in_(list(grouped)))
        .order_by(RecordAttachment.entity_id, RecordAttachment.sort_order, RecordAttachment.id)
    )
    for row in rows:
        grouped[row.entity_id].append(row)
    for item in records:
        if not grouped[item.id] and isinstance(item, (Certificate, Regulation)) and item.file_path:
            grouped[item.id].append(RecordAttachment(
                entity_type=kind, entity_id=item.id, file_path=item.file_path,
                file_name=item.file_name or item.file_path.rsplit("/", 1)[-1], sort_order=0,
            ))
    return grouped
