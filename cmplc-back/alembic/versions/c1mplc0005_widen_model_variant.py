"""Widen certificates.model_variant to 512 chars."""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0005"
down_revision = "c1mplc0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("certificates") as batch_op:
        batch_op.alter_column(
            "model_variant",
            existing_type=sa.String(128),
            type_=sa.String(512),
            existing_nullable=True,
        )


def downgrade() -> None:
    with op.batch_alter_table("certificates") as batch_op:
        batch_op.alter_column(
            "model_variant",
            existing_type=sa.String(512),
            type_=sa.String(128),
            existing_nullable=True,
        )
