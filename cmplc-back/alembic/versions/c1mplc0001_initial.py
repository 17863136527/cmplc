"""initial schema

Revision ID: c1mplc0001
Revises:
Create Date: 2026-10-19
"""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "certificate_types",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(128), nullable=False, unique=True),
        sa.Column("default_validity_months", sa.Integer(), nullable=True),
        sa.Column("reminder_days", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("annual_review_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("annual_review_interval_months", sa.Integer(), nullable=False, server_default="12"),
        sa.Column("annual_review_reminder_days", sa.Integer(), nullable=False, server_default="90"),
    )
    op.create_table(
        "certificates",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("number", sa.String(255), nullable=False),
        sa.Column("normalized_number", sa.String(255), nullable=False, server_default=""),
        sa.Column("type_id", sa.Integer(), sa.ForeignKey("certificate_types.id"), nullable=False),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("issue_date", sa.String(16)),
        sa.Column("expiry_date", sa.String(16)),
        sa.Column("annual_review_policy", sa.String(16), nullable=False, server_default="inherit"),
        sa.Column("annual_review_anchor_date", sa.String(16)),
        sa.Column("annual_review_interval_months", sa.Integer()),
        sa.Column("annual_review_reminder_days", sa.Integer()),
        sa.Column("file_path", sa.String(512)),
        sa.Column("file_name", sa.String(255)),
        sa.Column("notes", sa.Text()),
        sa.Column("platform", sa.String(255)),
        sa.Column("manufacturer", sa.String(255)),
        sa.Column("component_type", sa.String(128)),
        sa.Column("component_detail", sa.String(128)),
        sa.Column("model_type", sa.String(128)),
        sa.Column("model_variant", sa.String(128)),
        sa.Column("rops_kind", sa.String(128)),
        sa.Column("tire_code", sa.String(128)),
        sa.Column("tire_ply_rating", sa.String(64)),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("normalized_number", name="uq_certificates_normalized_number"),
    )
    op.create_table(
        "regulations",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("region", sa.String(64), nullable=False),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("file_path", sa.String(512)),
        sa.Column("file_name", sa.String(255)),
        sa.Column("description", sa.Text()),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "certificate_links",
        sa.Column("whole_certificate_id", sa.Integer(), sa.ForeignKey("certificates.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("component_certificate_id", sa.Integer(), sa.ForeignKey("certificates.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "tire_pairings",
        sa.Column("tire_certificate_id", sa.Integer(), sa.ForeignKey("certificates.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("paired_tire_certificate_id", sa.Integer(), sa.ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "annual_review_records",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("certificate_id", sa.Integer(), sa.ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("scheduled_due_date", sa.String(16), nullable=False),
        sa.Column("completed_date", sa.String(16), nullable=False),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("certificate_id", "scheduled_due_date", name="uq_annual_review_due"),
    )


def downgrade() -> None:
    op.drop_table("annual_review_records")
    op.drop_table("tire_pairings")
    op.drop_table("certificate_links")
    op.drop_table("regulations")
    op.drop_table("certificates")
    op.drop_table("certificate_types")
