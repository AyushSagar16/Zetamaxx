from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UTCDateTime, new_id, utcnow
from app.models.user import User


class Challenge(Base):
    """A 1v1: the same problems for two players over the same seconds. It is kept only while
    it is being played and for a day around that (`expires_at`); it never becomes a `Game`."""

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

    # A player may have no account. A token, which only their browser has, then says who they are:
    # the host has one only without an account, the guest always.
    host_token: Mapped[str | None] = mapped_column(String(43))
    host_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    host_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    host_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    host_rematch: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # asked for another game
    host_seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    # The other seat is taken once `guest_token` is set.
    guest_token: Mapped[str | None] = mapped_column(String(43))
    guest_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    guest_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    guest_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    guest_rematch: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    guest_seen_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    host: Mapped[User | None] = relationship(foreign_keys=[host_user_id], lazy="joined")
    guest: Mapped[User | None] = relationship(foreign_keys=[guest_user_id], lazy="joined")
