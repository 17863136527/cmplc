"""certificate type kind marker

Revision ID: c1mplc0002
Revises: c1mplc0001
Create Date: 2026-11-12
"""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0002"
down_revision = "c1mplc0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("certificate_types", sa.Column("kind", sa.String(32), nullable=False, server_default=""))
    # 给已有行回填稳定标记，之后代码不再依赖名称字符串识别 e-mark/ROPS
    op.execute("UPDATE certificate_types SET kind = 'emark' WHERE name = '欧盟emark认证'")
    op.execute("UPDATE certificate_types SET kind = 'rops' WHERE name = 'ROPS OECD认证'")


def downgrade() -> None:
    op.drop_column("certificate_types", "kind")
