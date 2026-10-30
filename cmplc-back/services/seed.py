from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models.entities import CertificateType

DEFAULT_TYPES = [
    ("俄罗斯CU认证", 60, 90),
    ("欧盟emark认证", None, 90),
    ("欧洲CE认证", None, 60),
    ("ROPS OECD认证", None, 90),
    ("发动机mar-1认证", 60, 120),
    ("RPA4排放认证", 60, 90),
]


async def seed_certificate_types(session: AsyncSession) -> None:
    count = await session.scalar(select(func.count()).select_from(CertificateType))
    if count:
        return
    for name, months, days in DEFAULT_TYPES:
        session.add(
            CertificateType(
                name=name,
                default_validity_months=months,
                reminder_days=days,
                annual_review_enabled=False,
                annual_review_interval_months=12,
                annual_review_reminder_days=90,
            )
        )
    await session.flush()
