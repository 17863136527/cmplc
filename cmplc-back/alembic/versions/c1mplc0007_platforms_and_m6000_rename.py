"""Add platforms table and rename legacy M6000及以上 platform to M6000."""

import re

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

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
PLATFORM_ALIASES_LOWER = {"m6000及以上": "M6000"}
PLATFORM_SPLIT_RE = re.compile(r"[、,，]")


def _canonical(name: str) -> str:
    cleaned = name.strip()
    if not cleaned:
        return ""
    return PLATFORM_ALIASES_LOWER.get(cleaned.lower(), cleaned)


def _parse_platforms(value: str | None) -> list[str]:
    if not value:
        return []
    result: list[str] = []
    seen_lower: set[str] = set()
    for part in PLATFORM_SPLIT_RE.split(value):
        canonical = _canonical(part)
        lowered = canonical.lower()
        if canonical and lowered not in seen_lower:
            seen_lower.add(lowered)
            result.append(canonical)
    return result


def _insert_platform_ignore(connection, platforms_table, name: str, sort_order: int) -> None:
    dialect = connection.dialect.name
    if dialect == "sqlite":
        stmt = sqlite_insert(platforms_table).values(name=name, sort_order=sort_order).on_conflict_do_nothing(
            index_elements=["name"]
        )
        connection.execute(stmt)
    elif dialect == "mysql":
        stmt = mysql_insert(platforms_table).values(name=name, sort_order=sort_order)
        stmt = stmt.on_duplicate_key_update(name=platforms_table.c.name)
        connection.execute(stmt)
    else:
        existing = connection.scalar(
            sa.select(platforms_table.c.id).where(sa.func.lower(platforms_table.c.name) == name.lower()).limit(1)
        )
        if existing is None:
            connection.execute(platforms_table.insert().values(name=name, sort_order=sort_order))


def upgrade() -> None:
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    if inspector.has_table("platforms"):
        platforms = sa.table(
            "platforms",
            sa.column("id", sa.Integer()),
            sa.column("name", sa.String(64)),
            sa.column("sort_order", sa.Integer()),
        )
    else:
        platforms = op.create_table(
            "platforms",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("name", sa.String(64), nullable=False, unique=True),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        )

    existing_rows = connection.execute(sa.select(platforms.c.name, platforms.c.sort_order)).fetchall()
    existing_lower = {row[0].lower() for row in existing_rows}
    max_order = max((row[1] for row in existing_rows), default=-1)
    next_order = max_order + 1

    for name in DEFAULT_PLATFORMS:
        if name.lower() not in existing_lower:
            _insert_platform_ignore(connection, platforms, name, next_order)
            existing_lower.add(name.lower())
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
        if normalized != raw_platform and "m6000及以上" in raw_platform.lower():
            connection.execute(
                sa.update(certificates)
                .where(certificates.c.id == cert_id)
                .values(platform=normalized)
            )
        for name in parsed:
            lowered = name.lower()
            if lowered not in existing_lower and len(name) <= 64:
                _insert_platform_ignore(connection, platforms, name, next_order)
                existing_lower.add(lowered)
                next_order += 1


def downgrade() -> None:
    op.drop_table("platforms")
