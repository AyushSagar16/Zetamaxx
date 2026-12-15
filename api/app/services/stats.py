"""Personal stats, computed in SQL.

Each function takes the filters that pick the games it counts: `ranked_games`
for scores (records, averages, the progress chart), `all_games` for whether and
when someone played (activity, streak, last played), where custom games count
too. Anything per-day groups by the stored `local_date`, so no timezone math happens here;
the only timezone-dependent input is "today" for the streak and date ranges,
which the caller derives from the profile owner's timezone.
"""

from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Game

RECENT_GAMES = 10
ROLLING_WINDOW = 7
ACTIVITY_DAYS = 365
IMPROVEMENT_DAYS = 30
RANGE_DAYS = {"30d": 30, "90d": 90}
# How many games the profile's per-game chart shows. The web app's range label says the same number.
SERIES_GAMES = 25


def all_games(user_id: str) -> list:
    return [Game.user_id == user_id]


def ranked_games(user_id: str) -> list:
    """Standard games only. A custom game's score depends on its settings, so it is never compared."""
    return [Game.user_id == user_id, Game.is_ranked.is_(True)]


def date_range(end: date, days: int) -> list[date]:
    """`days` consecutive dates ending on `end`. Steps whole dates, never 24-hour
    blocks, so daylight-saving days (23 or 25 hours long) cannot skip or repeat."""
    return [end - timedelta(days=offset) for offset in range(days - 1, -1, -1)]


async def personal_best(session: AsyncSession, filters: list) -> int | None:
    return (await session.execute(select(func.max(Game.score)).where(*filters))).scalar()


async def games_count(session: AsyncSession, filters: list) -> int:
    return (await session.execute(select(func.count()).select_from(Game).where(*filters))).scalar() or 0


async def recent_average(session: AsyncSession, filters: list, before: datetime | None = None) -> float | None:
    """Mean score of the last 10 games (optionally: the last 10 as of `before`)."""
    query = select(Game.score).where(*filters)
    if before is not None:
        query = query.where(Game.finished_at <= before)
    recent = query.order_by(Game.finished_at.desc(), Game.id.desc()).limit(RECENT_GAMES).subquery()
    value = (await session.execute(select(func.avg(recent.c.score)))).scalar()
    return None if value is None else round(float(value), 2)


async def recent_scores(session: AsyncSession, filters: list, limit: int) -> list[int]:
    """The scores of the last `limit` games, newest first."""
    query = select(Game.score).where(*filters).order_by(Game.finished_at.desc(), Game.id.desc()).limit(limit)
    return list((await session.execute(query)).scalars())


async def improvement(session: AsyncSession, filters: list, now: datetime) -> float | None:
    """Recent average now minus the recent average as it stood 30 days ago."""
    current = await recent_average(session, filters)
    earlier = await recent_average(session, filters, before=now - timedelta(days=IMPROVEMENT_DAYS))
    if current is None or earlier is None:
        return None
    return round(current - earlier, 2)


async def last_played(session: AsyncSession, filters: list) -> str | None:
    query = select(Game.local_finished_at).where(*filters)
    return (await session.execute(query.order_by(Game.finished_at.desc()).limit(1))).scalar()


async def streak(session: AsyncSession, filters: list, today: date) -> int:
    """Consecutive days with at least one game, ending today or yesterday."""
    query = select(Game.local_date).where(*filters).distinct().order_by(Game.local_date.desc())
    played = [date.fromisoformat(d) for d in (await session.execute(query.limit(3660))).scalars()]
    return count_streak(played, today)


def count_streak(played: list[date], today: date) -> int:
    """The run of consecutive days at the head of `played` (distinct dates, newest first), or 0
    when the newest is before yesterday."""
    if not played or played[0] < today - timedelta(days=1):
        return 0
    count, expected = 0, played[0]
    for day in played:
        if day != expected:
            break
        count += 1
        expected -= timedelta(days=1)
    return count


async def daily_series(session: AsyncSession, filters: list, since: date | None = None) -> list[dict]:
    """Per local day: best and mean score, plus the 7-game rolling mean as it
    stood after that day's last game. Days without games are omitted."""
    daily = (
        select(Game.local_date, func.max(Game.score), func.avg(Game.score), func.count())
        .where(*filters)
        .group_by(Game.local_date)
        .order_by(Game.local_date)
    )
    # The rolling mean runs over the whole game sequence (so the first day in
    # range still averages over the games before it), then one value per day.
    rolled = (
        select(
            Game.local_date.label("local_date"),
            func.avg(Game.score)
            .over(order_by=(Game.finished_at, Game.id), rows=(-(ROLLING_WINDOW - 1), 0))
            .label("rolling"),
            func.row_number()
            .over(partition_by=Game.local_date, order_by=(Game.finished_at.desc(), Game.id.desc()))
            .label("position"),
        )
        .where(*filters)
        .subquery()
    )
    rolling = select(rolled.c.local_date, rolled.c.rolling).where(rolled.c.position == 1)
    if since is not None:
        daily = daily.where(Game.local_date >= since.isoformat())
        rolling = rolling.where(rolled.c.local_date >= since.isoformat())

    rolling_by_date = dict((await session.execute(rolling)).all())
    return [
        {
            "date": local_date,
            "best": best,
            "avg": round(float(avg), 2),
            "games": games,
            "rolling_avg": round(float(rolling_by_date[local_date]), 2),
        }
        for local_date, best, avg, games in await session.execute(daily)
    ]


async def game_series(session: AsyncSession, filters: list, limit: int) -> list[dict]:
    """One point for each of the last `limit` games, oldest first: when it was
    played (the player's local time), its score, and the 7-game rolling mean as
    it stood after that game."""
    # As in `daily_series`, the rolling mean runs over the whole game sequence
    # before the cut, so the first games shown average over earlier ones.
    rolled = (
        select(
            Game.local_finished_at.label("at"),
            Game.score.label("score"),
            func.avg(Game.score)
            .over(order_by=(Game.finished_at, Game.id), rows=(-(ROLLING_WINDOW - 1), 0))
            .label("rolling"),
            Game.finished_at.label("finished_at"),
            Game.id.label("id"),
        )
        .where(*filters)
        .subquery()
    )
    query = (
        select(rolled.c.at, rolled.c.score, rolled.c.rolling)
        .order_by(rolled.c.finished_at.desc(), rolled.c.id.desc())
        .limit(limit)
    )
    newest_first = (await session.execute(query)).all()
    return [
        {"at": at, "score": score, "rolling_avg": round(float(rolling), 2)}
        for at, score, rolling in reversed(newest_first)
    ]


async def activity(session: AsyncSession, filters: list, today: date) -> list[dict]:
    """Games per day for the 365 days ending today (every day present, zeros included)."""
    days = date_range(today, ACTIVITY_DAYS)
    query = (
        select(Game.local_date, func.count())
        .where(*filters, Game.local_date >= days[0].isoformat(), Game.local_date <= days[-1].isoformat())
        .group_by(Game.local_date)
    )
    counts = dict((await session.execute(query)).all())
    return [{"date": day.isoformat(), "games": counts.get(day.isoformat(), 0)} for day in days]
