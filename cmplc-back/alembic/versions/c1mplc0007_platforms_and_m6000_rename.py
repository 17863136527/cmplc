"""Add platforms table and rename legacy M6000及以上 platform to M6000."""

import re

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0007"
down_revision = "c1mplc0006"
branch_labels = None
depends_on = None

DEFAULT_PLATFORMS = (
    "P1000",
    "P2000",
    "P3000",
    "P4000",
    "P4000L",
    "F3000",
    "F4000",
    "M2000",
    "M3000",
    "M4000/M5000",
    "M6000",
    "M7000",
    "M8000",
    "E8000",
)
PLATFORM_ALIASES = {"M6000及以上": "M6000"}
PLATFORM_SPLIT_RE = re.compile(r"[、,，]")


def _parse_platforms(value: str | None) -> list[str]:
    if not value:
        return []
    result: list[str] = []
    seen: set[str] = set()
    for part in PLATFORM_SPLIT_RE.split(value):
        cleaned = part.strip()
        if not cleaned:
            continue
        canonical = PLATFORM_ALIASES.get(cleaned, cleaned)
        if canonical not in seen:
            seen.add(canonical)
            result.append(canonical)
    return result


def upgrade() -> None:
    platforms = op.create_table(
        "platforms",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(64), nullable=False, unique=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
    )

    connection = op.get_bind()
    existing_names: set[str] = set()
    next_order = 0

    for name in DEFAULT_PLATFORMS:
        connection.execute(platforms.insert().values(name=name, sort_order=next_order))
        existing_names.add(name)
        next_order += 1

    certificates = sa.table(
        "certificates",
        sa.column("id", sa.Integer()),
        sa.column("platform", sa.String(255)),
    )
    rows = connection.execute(
        sa.select(certificates.c.id, certificates.c.platform).where(certificates.c.platform.is_not(None))
    ).fetchall()

    for cert_id, raw_platform in rows:
        if not raw_platform or not raw_platform.strip():
            continue
        parsed = _parse_platforms(raw_platform)
        normalized = "、".join(parsed)
        if normalized != raw_platform and "M6000及以上" in raw_platform:
            connection.execute(
                sa.update(certificates)
                .where(certificates.c.id == cert_id)
                .values(platform=normalized)
            )
        for name in parsed:
            if name not in existing_names and len(name) <= 64:
                connection.execute(platforms.insert().values(name=name, sort_order=next_order))
                existing_names.add(name)
                next_order += 1


def downgrade() -> None:
    op.drop_table("platforms")
