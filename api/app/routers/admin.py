"""The admin dashboard: who plays, and how much.

Open to the one player named by `ADMIN_USERNAME` (`require_admin`); to anyone else these
addresses answer 404. Nothing here counts the admin's own games: the page is about everyone else.
"""

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import require_admin
from app.db import get_session
from app.models import Game, User
from app.schemas.user import UserBrief
from app.services import stats
from app.services.localtime import today_in

router = APIRouter(prefix="/api/admin", tags=["admin"])

# The days of the "last 7 days" count (each player's own days).
ACTIVE_DAYS = 7
RANGE_DAYS = {"7d": 7, "30d": 30, "90d": 90}


async def _players(session: AsyncSession, admin: User) -> list[User]:
    return list((await session.execute(select(User).where(User.id != admin.id))).scalars())


def _latest_today(players: list[User], admin: User) -> date:
    """Today where it is latest among the players, so a day that has begun for any of them is
    already on the chart. The admin's own day does not count (nothing of theirs is shown),
    unless there is nobody else."""
    return max(today_in(timezone) for timezone in {p.timezone for p in players} or {admin.timezone})


@router.get("/users")
async def users(admin: User = Depends(require_admin), session: AsyncSession = Depends(get_session)):
    """Every player but the admin, whoever played last first; those who never played come
    after, by username. Counts are of every game, ranked or custom; `pb` is the ranked
    record. The 7 days are the player's own, from the stored `local_date`. `created_at` is
    when they signed up."""
    players = await _players(session, admin)
    totals = {
        user_id: (games, pb, last)
        for user_id, games, pb, last in await session.execute(
            select(
                Game.user_id,
                func.count(),
                func.max(case((Game.is_ranked.is_(True), Game.score))),
                func.max(Game.finished_at),
            )
            .where(Game.user_id != admin.id)
            .group_by(Game.user_id)
        )
    }
    # Per player and day, from before any player's 7 days could start: their todays can be up
    # to two dates apart across the date line.
    since = _latest_today(players, admin) - timedelta(days=ACTIVE_DAYS + 2)
    recent: dict[str, dict[str, int]] = {}
    for user_id, local_date, games in await session.execute(
        select(Game.user_id, Game.local_date, func.count())
        .where(Game.user_id != admin.id, Game.local_date >= since.isoformat())
        .group_by(Game.user_id, Game.local_date)
    ):
        recent.setdefault(user_id, {})[local_date] = games

    def entry(player: User) -> dict:
        games, pb, last = totals.get(player.id, (0, None, None))
        today = today_in(player.timezone)
        by_day = recent.get(player.id, {})
        return {
            "user": UserBrief.model_validate(player).model_dump(),
            "games": games,
            "week_games": sum(by_day.get(day.isoformat(), 0) for day in stats.date_range(today, ACTIVE_DAYS)),
            "pb": pb,
            "last_played_at": last,
            "created_at": player.created_at,
        }

    entries = [entry(player) for player in players]
    entries.sort(key=lambda e: e["user"]["username"])
    entries.sort(
        key=lambda e: e["last_played_at"].timestamp() if e["last_played_at"] else 0,
        reverse=True,
    )
    return {"users": entries}


@router.get("/activity")
async def activity(
    range: Literal["7d", "30d", "90d"] = "30d",
    admin: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
):
    """Each of the last N days (every day present, zeros included), for every player but the
    admin together: the games played (`ranked` and `custom` add up to `games`), how many
    different players played. A game belongs to the day it was for whoever played it."""
    players = await _players(session, admin)
    days = stats.date_range(_latest_today(players, admin), RANGE_DAYS[range])
    first, last = days[0].isoformat(), days[-1].isoformat()
    played = {
        local_date: (games, ranked, active)
        for local_date, games, ranked, active in await session.execute(
            select(
                Game.local_date,
                func.count(),
                func.count(case((Game.is_ranked.is_(True), 1))),
                func.count(Game.user_id.distinct()),
            )
            .where(Game.user_id != admin.id, Game.local_date >= first, Game.local_date <= last)
            .group_by(Game.local_date)
        )
    }

    def point(day: str) -> dict:
        games, ranked, active = played.get(day, (0, 0, 0))
        return {"date": day, "games": games, "ranked": ranked, "custom": games - ranked, "players": active}

    return {"range": range, "days": [point(day.isoformat()) for day in days]}
