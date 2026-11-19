"""Register existing object keys and serialize tire pairing writes."""

import re
import warnings

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0003"
down_revision = "c1mplc0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    occupied = set()
    conflicts = []
    for left, right in connection.execute(sa.text("SELECT tire_certificate_id, paired_tire_certificate_id FROM tire_pairings")):
        if left == right or left in occupied or right in occupied:
            conflicts.append((left, right))
        occupied.update((left, right))
    if conflicts:
        raise RuntimeError(f"历史轮胎配对存在自配对或多重占用，请先核对证书 ID: {conflicts}")

    op.create_table("attachments", sa.Column("key", sa.String(512), primary_key=True))
    op.create_table(
        "tire_pairing_lock",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("version", sa.Integer(), nullable=False),
    )
    connection.execute(sa.text("INSERT INTO tire_pairing_lock (id, version) VALUES (1, 0)"))
    keys = connection.execute(sa.text(
        "SELECT file_path FROM certificates WHERE file_path IS NOT NULL "
        "UNION SELECT file_path FROM regulations WHERE file_path IS NOT NULL"
    ))
    attachment_table = sa.table("attachments", sa.column("key", sa.String(512)))
    for (key,) in keys:
        if re.fullmatch(r"objects/[0-9a-f]{32}(?:\.[^/\\:\x00-\x1f\x7f]{1,15})?", key):
            connection.execute(attachment_table.insert().values(key=key))
        else:
            warnings.warn(f"未登记历史异常附件引用 {key!r}", RuntimeWarning, stacklevel=1)


def downgrade() -> None:
    op.drop_table("tire_pairing_lock")
    op.drop_table("attachments")
