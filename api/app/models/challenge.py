from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UTCDateTime, new_id, utcnow
from app.models.user import User


class ChallengePlayer(Base):
    """One player of a Versus game. They may have no account: a token, which only their browser
    has, then says who they are. The host has one only without an account, everyone else always."""

    __tablename__ = "challenge_players"
    __table_args__ = (
        UniqueConstraint("challenge_id", "seat", name="uq_challenge_players_seat"),
        UniqueConstraint("challenge_id", "user_id", name="uq_challenge_players_user"),
        UniqueConstraint("challenge_id", "token", name="uq_challenge_players_token"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    challenge_id: Mapped[str] = mapped_column(
        ForeignKey("challenges.id", ondelete="CASCADE"), nullable=False, index=True
    )
    seat: Mapped[int] = mapped_column(Integer, nullable=False)  # 1 for the host, then in order of joining
    is_host: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    token: Mapped[str | None] = mapped_column(String(43))
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    # The round the score is from. The player is in the game under way exactly when it is the
    # challenge's own `round`; 0 until their first game starts.
    round: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    joined_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)

    user: Mapped[User | None] = relationship(lazy="joined")


class Challenge(Base):
    """A Versus game: the same problems for every player over the same seconds. It is kept only
    while it is being played and for a day around that (`expires_at`); it never becomes a `Game`."""

    __tablename__ = "challenges"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    code: Mapped[str] = mapped_column(String(10), unique=True, nullable=False)  # what the link ends in
    settings: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    # Set when the host starts it. `starts_at` is a few seconds on: the countdown.
    seed: Mapped[int | None] = mapped_column(BigInteger)  # 32-bit unsigned
    starts_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    round: Mapped[int] = mapped_column(Integer, nullable=False, default=1)  # goes up with each rematch

    # From when a challenge had two seats, written into this row. Nothing reads them: the players
    # are `challenge_players` now. They stay because migrations never drop a column.
    host_token: Mapped[str | None] = mapped_column(String(43))
    host_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    host_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    host_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    host_rematch: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    host_seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    guest_token: Mapped[str | None] = mapped_column(String(43))
    guest_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    guest_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    guest_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    guest_rematch: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    guest_seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    players: Mapped[list[ChallengePlayer]] = relationship(lazy="selectin", order_by=ChallengePlayer.seat)
