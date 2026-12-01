"""Add built-in 整机COC文件 certificate type for existing databases."""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0009"
down_revision = "c1mplc0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    certificate_types = sa.table(
        "certificate_types",
        sa.column("id", sa.Integer()),
        sa.column("name", sa.String(128)),
        sa.column("kind", sa.String(32)),
        sa.column("default_validity_months", sa.Integer()),
        sa.column("reminder_days", sa.Integer()),
        sa.column("annual_review_enabled", sa.Boolean()),
        sa.column("annual_review_interval_months", sa.Integer()),
        sa.column("annual_review_reminder_days", sa.Integer()),
    )
    total = connection.scalar(sa.select(sa.func.count()).select_from(certificate_types)) or 0
    if total == 0:
        return

    existing_coc = connection.scalar(
        sa.select(certificate_types.c.id).where(certificate_types.c.kind == "coc").limit(1)
    )
    if existing_coc is not None:
        return

    by_name = connection.execute(
        sa.select(certificate_types.c.id, certificate_types.c.kind)
        .where(sa.func.lower(certificate_types.c.name) == "整机coc文件")
        .limit(1)
    ).first()
    if by_name is not None:
        row_id, row_kind = by_name
        # 绝不覆盖已被占用为其他内置类型（如 emark/rops/eac）的 kind，避免破坏既有证书分类语义
        if not (row_kind or "").strip():
            connection.execute(
                sa.update(certificate_types)
                .where(certificate_types.c.id == row_id)
                .values(kind="coc")
            )
        return

    connection.execute(
        certificate_types.insert().values(
            name="整机COC文件",
            kind="coc",
            default_validity_months=None,
            reminder_days=90,
            annual_review_enabled=False,
            annual_review_interval_months=12,
            annual_review_reminder_days=90,
        )
    )


def downgrade() -> None:
    pass
