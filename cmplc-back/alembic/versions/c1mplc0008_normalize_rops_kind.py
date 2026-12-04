"""Normalize legacy ROPS kind values by stripping parenthetical descriptions."""

import re

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0008"
down_revision = "c1mplc0007"
branch_labels = None
depends_on = None

ROPS_COMPONENT_TYPE = "翻车保护结构(ROPS)"
_ROPS_CODE_WITH_DESC_RE = re.compile(r"^\s*CODE\s*(\d+)\s*(?:[（(][^）)]*[）)])?\s*$", re.IGNORECASE)


def _normalize(value: str | None) -> str | None:
    if not value:
        return value
    matched = _ROPS_CODE_WITH_DESC_RE.match(value.strip())
    if matched:
        return f"CODE {matched.group(1)}"
    return value


def upgrade() -> None:
    connection = op.get_bind()
    certificates = sa.table(
        "certificates",
        sa.column("id", sa.Integer()),
        sa.column("rops_kind", sa.String(128)),
        sa.column("component_type", sa.String(128)),
        sa.column("component_detail", sa.String(128)),
    )
    rows = connection.execute(
        sa.select(
            certificates.c.id,
            certificates.c.rops_kind,
            certificates.c.component_type,
            certificates.c.component_detail,
        ).where(
            sa.or_(
                certificates.c.rops_kind.is_not(None),
                certificates.c.component_type == ROPS_COMPONENT_TYPE,
            )
        )
    ).fetchall()

    for cert_id, rops_kind, component_type, component_detail in rows:
        updates: dict[str, str | None] = {}
        normalized_rops = _normalize(rops_kind)
        if normalized_rops != rops_kind:
            updates["rops_kind"] = normalized_rops
        if component_type == ROPS_COMPONENT_TYPE:
            normalized_detail = _normalize(component_detail)
            if normalized_detail != component_detail:
                updates["component_detail"] = normalized_detail
        if updates:
            connection.execute(
                sa.update(certificates).where(certificates.c.id == cert_id).values(**updates)
            )


def downgrade() -> None:
    pass
