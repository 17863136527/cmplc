"""Ordered multi-attachments table for certificates, regulations, and annual reviews."""

from alembic import op
import sqlalchemy as sa


revision = "c1mplc0012"
down_revision = "c1mplc0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "record_attachments",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("entity_type", sa.String(32), nullable=False),
        sa.Column("entity_id", sa.Integer(), nullable=False),
        sa.Column("file_path", sa.String(512), nullable=False),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_record_attachments_entity", "record_attachments", ["entity_type", "entity_id", "sort_order", "id"])
    op.create_index("ix_record_attachments_file_path", "record_attachments", ["file_path"])
    for kind, table in (("certificate", "certificates"), ("regulation", "regulations")):
        op.execute(f"""
            INSERT INTO record_attachments (entity_type, entity_id, file_path, file_name, sort_order)
            SELECT '{kind}', id, file_path, COALESCE(NULLIF(file_name, ''), file_path), 0
            FROM {table} WHERE file_path IS NOT NULL AND file_path <> ''
        """)
        op.execute(f"UPDATE {table} SET file_path = NULL, file_name = NULL WHERE file_path IS NULL OR file_path = ''")
        op.execute(f"UPDATE {table} SET file_name = file_path WHERE file_path IS NOT NULL AND (file_name IS NULL OR file_name = '')")


def downgrade() -> None:
    op.drop_table("record_attachments")
