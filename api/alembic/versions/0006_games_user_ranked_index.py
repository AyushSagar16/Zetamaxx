"""games: an index for one player's latest ranked games

Revision ID: 0006
Revises: 0005
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_games_user_ranked_finished", "games", ["user_id", "is_ranked", sa.text("finished_at DESC")])


def downgrade() -> None:
    op.drop_index("ix_games_user_ranked_finished", "games")
