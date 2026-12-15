"""challenges: 1v1 games, kept only while they are being played

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa
from alembic import op

from app.models.base import UTCDateTime

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "challenges",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("code", sa.String(10), nullable=False, unique=True),
        sa.Column("settings", sa.JSON, nullable=False),
        sa.Column("created_at", UTCDateTime, nullable=False),
        sa.Column("expires_at", UTCDateTime, nullable=False),
        sa.Column("seed", sa.BigInteger),
        sa.Column("starts_at", UTCDateTime),
        sa.Column("host_token", sa.String(43)),
        sa.Column("host_user_id", sa.String(36), sa.ForeignKey("users.id")),
        sa.Column("host_score", sa.Integer, nullable=False, server_default="0"),
        sa.Column("host_done", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("host_seen_at", UTCDateTime),
        sa.Column("guest_token", sa.String(43)),
        sa.Column("guest_user_id", sa.String(36), sa.ForeignKey("users.id")),
        sa.Column("guest_score", sa.Integer, nullable=False, server_default="0"),
        sa.Column("guest_done", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("guest_seen_at", UTCDateTime),
    )
    op.create_index("ix_challenges_expires", "challenges", ["expires_at"])


def downgrade() -> None:
    op.drop_table("challenges")
