"""Business types, independent EAC roles and persistent category tags."""

from alembic import op
import sqlalchemy as sa

revision = "c1mplc0004"
down_revision = "c1mplc0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("certificates", sa.Column("business_type", sa.String(32), nullable=True))
    op.add_column("certificates", sa.Column("certificate_role", sa.String(16), nullable=True))
    tags = op.create_table(
        "eac_category_tags",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("label", sa.String(64), nullable=False, unique=True),
    )
    connection = op.get_bind()
    connection.execute(sa.text(
        "UPDATE certificate_types SET kind = 'eac' "
        "WHERE name = '俄罗斯CU认证' AND (kind = '' OR kind IS NULL)"
    ))
    connection.execute(sa.text(
        "UPDATE certificates SET certificate_role = CASE "
        "WHEN category IN ('整机证书', '整车证书', '整车认证') THEN 'whole' ELSE 'component' END "
        "WHERE type_id IN (SELECT id FROM certificate_types WHERE kind = 'eac')"
    ))
    categories = connection.execute(sa.text(
        "SELECT DISTINCT c.category FROM certificates c "
        "JOIN certificate_types t ON c.type_id = t.id WHERE t.kind = 'eac'"
    ))
    for (category,) in categories:
        label = (category or "").strip()
        if label and connection.scalar(sa.select(tags.c.id).where(tags.c.label == label)) is None:
            connection.execute(tags.insert().values(label=label))


def downgrade() -> None:
    op.drop_table("eac_category_tags")
    op.drop_column("certificates", "certificate_role")
    op.drop_column("certificates", "business_type")
    op.execute("UPDATE certificate_types SET kind = '' WHERE kind = 'eac'")
