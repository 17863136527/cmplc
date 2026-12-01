"""Add is_placeholder flag to certificates."""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0006"
down_revision = "c1mplc0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "certificates",
        sa.Column("is_placeholder", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("certificates", "is_placeholder")
