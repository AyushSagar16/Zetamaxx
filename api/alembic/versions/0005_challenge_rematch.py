"""challenges: rounds, and who has asked for another

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("challenges") as batch:
        batch.add_column(sa.Column("round", sa.Integer, nullable=False, server_default="1"))
        batch.add_column(sa.Column("host_rematch", sa.Boolean, nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column("guest_rematch", sa.Boolean, nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("challenges") as batch:
        batch.drop_column("guest_rematch")
        batch.drop_column("host_rematch")
        batch.drop_column("round")
