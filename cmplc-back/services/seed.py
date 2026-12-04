from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models.entities import CertificateType, Platform
from services.platforms import DEFAULT_PLATFORMS

# (名称, 标记kind, 默认有效期月, 到期提醒天)
DEFAULT_TYPES = [
    ("俄罗斯CU认证", "eac", 60, 90),
    ("欧盟emark认证", "emark", None, 90),
    ("欧洲CE认证", "", None, 60),
    ("ROPS OECD认证", "rops", None, 90),
    ("发动机mar-1认证", "", 60, 120),
    ("RPA4排放认证", "", 60, 90),
    ("整机COC文件", "coc", None, 90),
]


async def seed_certificate_types(session: AsyncSession) -> None:
    count = await session.scalar(select(func.count()).select_from(CertificateType))
    if count:
        return
    for name, kind, months, days in DEFAULT_TYPES:
        session.add(
            CertificateType(
                name=name,
                kind=kind,
                default_validity_months=months,
                reminder_days=days,
                annual_review_enabled=False,
                annual_review_interval_months=12,
                annual_review_reminder_days=90,
            )
        )
    await session.flush()


async def seed_platforms(session: AsyncSession) -> None:
    count = await session.scalar(select(func.count()).select_from(Platform))
    if count:
        return
    for sort_order, name in enumerate(DEFAULT_PLATFORMS):
        session.add(Platform(name=name, sort_order=sort_order))
    await session.flush()
