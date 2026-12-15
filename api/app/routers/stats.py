from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import optional_user
from app.db import get_session
from app.errors import not_found
from app.models import User, utcnow
from app.schemas.user import UserBrief
from app.services import score_range, stats
from app.services.localtime import today_in
from app.services.visibility import sees_names

router = APIRouter(prefix="/api/users", tags=["stats"])


async def get_target(session: AsyncSession, username: str) -> User:
    target = (await session.execute(select(User).where(User.username == username))).scalar_one_or_none()
    if target is None:
        raise not_found("No such user")
    return target


@router.get("/{username}/stats")
async def user_stats(
    username: str,
    viewer: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Scores come from ranked games only. Custom games count where the question
    is whether someone played: the totals, the streak and the last game."""
    target = await get_target(session, username)
    ranked, played = stats.ranked_games(target.id), stats.all_games(target.id)
    return {
        "user": UserBrief.of(target, sees_names(viewer)).model_dump(),
        "is_self": viewer is not None and viewer.id == target.id,
        "pb": await stats.personal_best(session, ranked),
        "games": await stats.games_count(session, ranked),
        "total_games": await stats.games_count(session, played),
        "recent_avg": await stats.recent_average(session, ranked),
        "improvement": await stats.improvement(session, ranked, utcnow()),
        "streak": await stats.streak(session, played, today_in(target.timezone)),
        "last_played": await stats.last_played(session, played),
    }


@router.get("/{username}/series")
async def user_series(
    username: str,
    range: Literal["games", "30d", "90d"] = "games",
    session: AsyncSession = Depends(get_session),
):
    """The profile's progress chart, for ranked games. "games" is the last 25
    games, one point each; the other ranges cover the last N days with one
    point per day."""
    target = await get_target(session, username)
    today = today_in(target.timezone)
    filters = stats.ranked_games(target.id)
    if range == "games":
        points = await stats.game_series(session, filters, stats.SERIES_GAMES)
        # The stored local time starts with the local date.
        since = points[0]["at"][:10] if points else today.isoformat()
    else:
        since_date = today - timedelta(days=stats.RANGE_DAYS[range] - 1)
        points = await stats.daily_series(session, filters, since_date)
        since = since_date.isoformat()
    return {
        "range": range,
        "from": since,
        "to": today.isoformat(),
        "per": "game" if range == "games" else "day",
        "points": points,
    }


@router.get("/{username}/score-range")
async def user_score_range(
    username: str,
    session: AsyncSession = Depends(get_session),
):
    """The profile's "Score range" card: a bell curve fitted to the last ranked games."""
    target = await get_target(session, username)
    filters = stats.ranked_games(target.id)
    scores = await stats.recent_scores(session, filters, score_range.WINDOW)
    return score_range.score_range(scores, await stats.personal_best(session, filters))


@router.get("/{username}/activity")
async def user_activity(
    username: str,
    session: AsyncSession = Depends(get_session),
):
    """Games per day for the last year, ranked and custom alike."""
    target = await get_target(session, username)
    days = await stats.activity(session, stats.all_games(target.id), today_in(target.timezone))
    return {"days": days, "total": sum(day["games"] for day in days)}
