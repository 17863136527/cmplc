"""Add platform_type to platforms; history rows become 拖拉机."""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0011"
down_revision = "c1mplc0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "platforms",
        sa.Column("platform_type", sa.String(16), nullable=False, server_default="拖拉机"),
    )
    op.execute("UPDATE platforms SET platform_type = '拖拉机'")


def downgrade() -> None:
    op.drop_column("platforms", "platform_type")
