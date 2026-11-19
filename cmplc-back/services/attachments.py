from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from models.entities import Attachment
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
