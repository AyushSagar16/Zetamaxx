import secrets
import string
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, case, delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.auth import optional_user, require_user
from app.db import get_session
from app.errors import APIError, not_found
from app.models import Game, Group, GroupMember, User, utcnow
from app.routers.games import PAGE_SIZE, page_query, to_page
from app.schemas.game import GamePage
from app.schemas.user import UserBrief
from app.services import stats
from app.services.localtime import today_in
from app.services.visibility import sees_names

router = APIRouter(prefix="/api", tags=["groups"])

INVITE_ALPHABET = string.ascii_lowercase + string.digits
# "This week" on a group's page: the seven days up to now.
WEEK = timedelta(days=7)
# Enough for a class or a team; the page lists every member on one board.
MAX_MEMBERS = 50
# How much of the leaderboard an invite link shows before joining.
PREVIEW_MEMBERS = 5


def new_invite_code() -> str:
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(10))


class GroupIn(BaseModel):
    """A group's name: all that is asked for to create one, and all that can be changed."""

    name: str = Field(min_length=1, max_length=40)

    @field_validator("name")
    @classmethod
    def _trim_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name cannot be blank")
        return value


async def _membership(session: AsyncSession, group_id: str, user_id: str) -> GroupMember | None:
    return await session.get(GroupMember, (group_id, user_id))


async def _group_for_member(session: AsyncSession, group_id: str, user: User) -> tuple[Group, GroupMember]:
    """The group and the caller's membership. Non-members cannot tell it exists."""
    group = await session.get(Group, group_id)
    member = await _membership(session, group_id, user.id) if group else None
    if group is None or member is None:
        raise not_found("No such group")
    return group, member


async def _member_count(session: AsyncSession, group_id: str) -> int:
    query = select(func.count()).select_from(GroupMember).where(GroupMember.group_id == group_id)
    return (await session.execute(query)).scalar() or 0


def _member_games(group_id: str, *, ranked: bool, since_joining: bool = False):
    """Games by the members of a group: the ranked ones, or every game. `since_joining` keeps
    only what each member played after joining."""
    join = and_(GroupMember.user_id == Game.user_id, GroupMember.group_id == group_id)
    if since_joining:
        join = and_(join, Game.finished_at >= GroupMember.joined_at)
    query = select(Game).join(GroupMember, join)
    return query.where(Game.is_ranked.is_(True)) if ranked else query


async def _streak(session: AsyncSession, group_id: str, members: list[GroupMember]) -> int:
    """Days in a row on which at least one member played, counted from when each joined: the
    streak is the group's, not whatever its members brought with them. A day is the player's own
    (`local_date`), and "today" is the earliest today among the members, so the streak is not
    lost while someone still has the rest of their day to play.

    A member further east can already have played on a later date than that. Those days are
    counted on top, but only when nothing is missing before them: a game on Tuesday in Tokyo
    must not hide that Monday, still under way in New York, has no game yet."""
    if not members:
        return 0
    g = _member_games(group_id, ranked=False, since_joining=True).subquery()
    query = select(g.c.local_date).distinct().order_by(g.c.local_date.desc()).limit(3660)
    played = [date.fromisoformat(day) for day in (await session.execute(query)).scalars()]
    today = min(today_in(m.user.timezone) for m in members)
    so_far = [day for day in played if day <= today]
    streak = stats.count_streak(so_far, today)
    if streak == 0 or so_far[0] == today:
        # Today is played (or there is no streak to break): the days after it carry straight on.
        ahead = {day for day in played if day > today}
        day = today + timedelta(days=1)
        while day in ahead:
            streak += 1
            day += timedelta(days=1)
    return streak


async def _detail(session: AsyncSession, group: Group) -> dict:
    """Everything a group's page shows except its chart and feed: the members with the figures
    of the leaderboard, and the group's streak."""
    members = list(
        (
            await session.execute(
                select(GroupMember).where(GroupMember.group_id == group.id).order_by(GroupMember.joined_at)
            )
        )
        .scalars()
        .all()
    )
    week_ago = utcnow() - WEEK
    ranked = Game.is_ranked.is_(True)
    this_week = Game.finished_at >= week_ago
    # Scores are ranked games only; how much and how lately someone played counts every game.
    figures = {
        user_id: rest
        for user_id, *rest in await session.execute(
            select(
                Game.user_id,
                func.max(case((ranked, Game.score))),
                func.max(case((and_(ranked, this_week), Game.score))),
                func.count(case((this_week, 1))),
                func.max(Game.finished_at),
            )
            .where(Game.user_id.in_([m.user_id for m in members]))
            .group_by(Game.user_id)
        )
    }

    def entry(member: GroupMember) -> dict:
        pb, week_best, week_games, last = figures.get(member.user_id, (None, None, 0, None))
        return {
            "user": UserBrief.model_validate(member.user).model_dump(),
            "joined_at": member.joined_at,
            "pb": pb,
            "week_best": week_best,
            "week_games": week_games,
            "last_played_at": last,
        }

    return {
        "id": group.id,
        "name": group.name,
        "invite_code": group.invite_code,
        "created_at": group.created_at,
        "streak": await _streak(session, group.id, members),
        "members": [entry(m) for m in members],
    }


# --- groups ---------------------------------------------------------------------------------------
# Everyone in a group is equal: any member can rename it, share its invite link and
# remove anyone, themselves included. `owner_id` only records who created it, and a member's
# `role` is not read.


@router.post("/groups")
async def create_group(body: GroupIn, user: User = Depends(require_user), session: AsyncSession = Depends(get_session)):
    group = Group(name=body.name, owner_id=user.id, invite_code=new_invite_code())
    session.add(group)
    await session.flush()
    session.add(GroupMember(group_id=group.id, user_id=user.id, role="owner"))
    await session.commit()
    return await _detail(session, group)


@router.get("/groups")
async def my_groups(user: User = Depends(require_user), session: AsyncSession = Depends(get_session)):
    # Counted for the caller's groups only, not for every group there is.
    members = select(func.count()).select_from(GroupMember).where(GroupMember.group_id == Group.id).scalar_subquery()
    mine = aliased(GroupMember)
    query = (
        select(Group, members)
        .join(mine, and_(mine.group_id == Group.id, mine.user_id == user.id))
        .order_by(func.lower(Group.name), Group.id)
    )
    return {
        "groups": [
            {"id": group.id, "name": group.name, "member_count": members}
            for group, members in await session.execute(query)
        ]
    }


@router.get("/groups/{group_id}")
async def get_group(group_id: str, user: User = Depends(require_user), session: AsyncSession = Depends(get_session)):
    group, _ = await _group_for_member(session, group_id, user)
    return await _detail(session, group)


@router.patch("/groups/{group_id}")
async def rename_group(
    group_id: str, body: GroupIn, user: User = Depends(require_user), session: AsyncSession = Depends(get_session)
):
    group, _ = await _group_for_member(session, group_id, user)
    group.name = body.name
    await session.commit()
    return {"id": group.id, "name": group.name}


# --- invites ----------------------------------------------------------------------------------


async def _group_by_code(session: AsyncSession, code: str) -> Group:
    group = (await session.execute(select(Group).where(Group.invite_code == code))).scalar_one_or_none()
    if group is None:
        raise not_found("This invite link is not valid")
    return group


@router.get("/invites/{code}")
async def preview_invite(
    code: str,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """What a group looks like before joining: its name, size, streak and record, and the top of
    its leaderboard. Works signed out, so the link can be shared; whoever holds the link could
    join and see all of it, so the link is what keeps this from everyone else. A signed-out
    viewer gets usernames only, as everywhere."""
    group = await _group_by_code(session, code)
    detail = await _detail(session, group)
    named = sees_names(user)
    # Best record first; members with no ranked game last, by name.
    ranked = sorted(detail["members"], key=lambda m: (m["pb"] is None, -(m["pb"] or 0), m["user"]["username"]))
    return {
        "group": {
            "id": group.id,
            "name": group.name,
            "member_count": len(ranked),
            "streak": detail["streak"],
            "record": ranked[0]["pb"] if ranked else None,
        },
        "top": [
            {"user": {**m["user"], "display_name": m["user"]["display_name"] if named else None}, "pb": m["pb"]}
            for m in ranked[:PREVIEW_MEMBERS]
        ],
        "already_member": user is not None and await _membership(session, group.id, user.id) is not None,
    }


@router.post("/invites/{code}/join")
async def join_group(code: str, user: User = Depends(require_user), session: AsyncSession = Depends(get_session)):
    group = await _group_by_code(session, code)
    joined = {"group_id": group.id, "name": group.name}  # read now: a rollback below would expire the row
    group_id, user_id = group.id, user.id
    if await _membership(session, group_id, user_id) is None:
        full = APIError(409, "group_full", f"This group is full ({MAX_MEMBERS} members)")
        if await _member_count(session, group_id) >= MAX_MEMBERS:
            raise full
        session.add(GroupMember(group_id=group_id, user_id=user_id, role="member"))
        try:
            # Written first, then counted again before it is kept: of several players taking the
            # last place at the same moment, only as many get in as there is room for.
            await session.flush()
            if await _member_count(session, group_id) > MAX_MEMBERS:
                await session.rollback()
                raise full
            await session.commit()
        except IntegrityError as exc:
            await session.rollback()
            # Joined a moment ago by the same player (a double click, a second tab): already a
            # member. Anything else is the group having gone in that moment (its last member left).
            if await _membership(session, group_id, user_id) is None:
                raise not_found("This invite link is not valid") from exc
    return joined


@router.delete("/groups/{group_id}/members/{username}", status_code=204)
async def remove_member(
    group_id: str,
    username: str,
    user: User = Depends(require_user),
    session: AsyncSession = Depends(get_session),
):
    """Leave a group (yourself) or remove someone else from it. A group nobody is left in is
    deleted; games are untouched, they belong to players."""
    await _group_for_member(session, group_id, user)
    target_user = (await session.execute(select(User).where(User.username == username))).scalar_one_or_none()
    target = await _membership(session, group_id, target_user.id) if target_user else None
    if target is None:
        raise not_found("No such member")

    await session.delete(target)
    await session.flush()
    if await _member_count(session, group_id) == 0:
        await session.execute(delete(Group).where(Group.id == group_id))
    await session.commit()
    return Response(status_code=204)


# --- chart and feed: computed from games joined through group_members, never copied ---------------


@router.get("/groups/{group_id}/series")
async def group_series(
    group_id: str,
    range: Literal["30d", "90d"] = "90d",
    user: User = Depends(require_user),
    session: AsyncSession = Depends(get_session),
):
    """What the chart of records needs: for each member, their record as it stood before the
    range began (`before`) and their best ranked score on each day in it they played, each by
    their own `local_date`. The page works out each record as it grew. `from` and `to` are the
    ends of the range: `to` is today for the member whose day is furthest on."""
    await _group_for_member(session, group_id, user)
    members = (
        (
            await session.execute(
                select(GroupMember).where(GroupMember.group_id == group_id).order_by(GroupMember.joined_at)
            )
        )
        .scalars()
        .all()
    )
    g = _member_games(group_id, ranked=True).subquery()
    # A day of slack covers members who are ahead of UTC.
    start = (utcnow() - timedelta(days=stats.RANGE_DAYS[range])).date().isoformat()
    earlier = select(g.c.user_id, func.max(g.c.score)).where(g.c.local_date < start).group_by(g.c.user_id)
    before = dict((await session.execute(earlier)).all())
    daily = (
        select(g.c.user_id, g.c.local_date, func.max(g.c.score))
        .where(g.c.local_date >= start)
        .group_by(g.c.user_id, g.c.local_date)
        .order_by(g.c.local_date)
    )
    points: dict[str, list[dict]] = {}
    for user_id, local_date, best in await session.execute(daily):
        points.setdefault(user_id, []).append({"date": local_date, "best": best})

    return {
        "range": range,
        "from": start,
        "to": max(today_in(m.user.timezone) for m in members).isoformat(),
        "members": [
            {
                "user": UserBrief.model_validate(m.user).model_dump(),
                "before": before.get(m.user_id),
                "points": points.get(m.user_id, []),
            }
            for m in members
        ],
    }


@router.get("/groups/{group_id}/feed", response_model=GamePage)
async def group_feed(
    group_id: str,
    cursor: str | None = None,
    limit: int = Query(PAGE_SIZE, ge=1, le=100),
    user: User = Depends(require_user),
    session: AsyncSession = Depends(get_session),
):
    await _group_for_member(session, group_id, user)
    query = page_query(_member_games(group_id, ranked=True), cursor, limit)
    return to_page(list((await session.execute(query)).scalars().all()), limit)
