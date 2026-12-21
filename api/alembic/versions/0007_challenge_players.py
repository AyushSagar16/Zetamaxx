"""challenge_players: a challenge's players as rows, so it can have more than two

Revision ID: 0007
Revises: 0006
"""

import uuid

import sqlalchemy as sa
from alembic import op

from app.models.base import UTCDateTime

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


# What the old row holds of each of its two players, as `host_…` and `guest_…`.
SEAT = (
    ("token", sa.String),
    ("user_id", sa.String),
    ("score", sa.Integer),
    ("done", sa.Boolean),
    ("seen_at", UTCDateTime),
)


def upgrade() -> None:
    players = op.create_table(
        "challenge_players",
        sa.Column("id", sa.String(36), primary_key=True),
        # Deleted with their challenge by the database itself: the release before this one deletes
        # expired challenges without knowing of this table, and must still be able to after a rollback.
        sa.Column("challenge_id", sa.String(36), sa.ForeignKey("challenges.id", ondelete="CASCADE"), nullable=False),
        sa.Column("seat", sa.Integer, nullable=False),
        sa.Column("is_host", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("token", sa.String(43)),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id")),
        sa.Column("round", sa.Integer, nullable=False, server_default="0"),
        sa.Column("score", sa.Integer, nullable=False, server_default="0"),
        sa.Column("done", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("seen_at", UTCDateTime),
        sa.Column("joined_at", UTCDateTime, nullable=False),
        sa.UniqueConstraint("challenge_id", "seat", name="uq_challenge_players_seat"),
        sa.UniqueConstraint("challenge_id", "user_id", name="uq_challenge_players_user"),
        sa.UniqueConstraint("challenge_id", "token", name="uq_challenge_players_token"),
    )
    op.create_index("ix_challenge_players_challenge_id", "challenge_players", ["challenge_id"])

    # The two players each challenge has in its own row until now, so a link already sent still works.
    seats = [sa.column(f"{side}_{name}", kind) for side in ("host", "guest") for name, kind in SEAT]
    challenges = sa.table(
        "challenges",
        sa.column("id", sa.String),
        sa.column("round", sa.Integer),
        sa.column("created_at", UTCDateTime),
        sa.column("starts_at", UTCDateTime),
        *seats,
    )
    rows = []
    for old in op.get_bind().execute(sa.select(challenges)).mappings():
        for seat, side in enumerate(("host", "guest"), start=1):
            if side == "guest" and old["guest_token"] is None:
                continue  # nobody had accepted
            rows.append(
                {
                    "id": str(uuid.uuid4()),
                    "challenge_id": old["id"],
                    "seat": seat,
                    "is_host": side == "host",
                    "token": old[f"{side}_token"],
                    "user_id": old[f"{side}_user_id"],
                    "round": old["round"] if old["starts_at"] else 0,
                    "score": old[f"{side}_score"],
                    "done": old[f"{side}_done"],
                    "seen_at": old[f"{side}_seen_at"],
                    "joined_at": old["created_at"],
                }
            )
    if rows:
        op.bulk_insert(players, rows)


def downgrade() -> None:
    op.drop_table("challenge_players")
