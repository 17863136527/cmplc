"""Add operation logs table and record creator (importer) fields."""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0010"
down_revision = "c1mplc0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("certificates", sa.Column("created_by_name", sa.String(128), nullable=True))
    op.add_column("certificates", sa.Column("created_by_username", sa.String(128), nullable=True))
    op.add_column("regulations", sa.Column("created_by_name", sa.String(128), nullable=True))
    op.add_column("regulations", sa.Column("created_by_username", sa.String(128), nullable=True))
    op.create_table(
        "operation_logs",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), nullable=True),
        sa.Column("username", sa.String(128), nullable=True),
        sa.Column("name", sa.String(128), nullable=True),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column("target_kind", sa.String(16), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=True),
        sa.Column("target_name", sa.String(255), nullable=True),
        sa.Column("detail", sa.String(512), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("operation_logs")
    op.drop_column("regulations", "created_by_username")
    op.drop_column("regulations", "created_by_name")
    op.drop_column("certificates", "created_by_username")
    op.drop_column("certificates", "created_by_name")