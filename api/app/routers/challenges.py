"""Versus: one game for up to 50 players.

One player makes a challenge and sends its link; anyone who opens it can join, and nobody needs
an account. The maker then starts it, and everyone plays the same problems over the same seconds.
While the page is open each browser calls `sync` about once a second, which carries its own score
up and everyone else's down. Afterwards the host can start another round under the same link.

Nothing here is saved to a match history and no record comes of it, so unlike `games` the
scores are the ones the browsers report.
"""

import re
import secrets
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import delete, exists, func, insert, literal, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import optional_user
from app.db import get_session
from app.errors import APIError, forbidden, not_found
from app.game.settings import GameSettings
from app.models import Challenge, ChallengePlayer, User, UTCDateTime, new_id, utcnow
from app.routers.groups import new_invite_code
from app.schemas.user import UserBrief
from app.services.validation import MAX_PROBLEMS
from app.services.visibility import sees_names

router = APIRouter(prefix="/api/challenges", tags=["challenges"])

MAX_PLAYERS = 50
LIFETIME = timedelta(hours=24)  # from when it is made, and again from each time someone joins or it starts
COUNTDOWN = timedelta(seconds=4)  # 3, 2, 1, and a second for the other browsers to hear of it
# How long after the end a last score may still arrive. Then the result stands, whoever is missing.
FINAL_GRACE = timedelta(seconds=5)
# A player not heard from for this long is taken to have left the page.
AWAY_AFTER = timedelta(seconds=10)
SEEN_EVERY = timedelta(seconds=3)  # how often that is written down

TOKEN = re.compile(r"[\w-]{43}", re.ASCII)  # 32 random bytes, as `token_urlsafe` writes them
SETTINGS_CHANGED = APIError(409, "settings_changed", "The settings have just changed. Take a look and join again")

Role = Literal["host", "player"]


class ChallengeIn(BaseModel):
    settings: GameSettings


class TokenIn(BaseModel):
    """Who is asking, when they have no account: the token they got on making or joining it."""

    token: str | None = Field(None, max_length=64)


class ChangeIn(ChallengeIn, TokenIn):
    pass


class JoinIn(TokenIn):
    """`token` is one the browser made up and kept before asking, so that a player whose answer was
    lost on the way can ask again and still be the same player."""

    settings: GameSettings | None = None  # what the player was shown


class SyncIn(TokenIn):
    round: int = Field(1, ge=1, le=1_000_000)  # the game the score is from: a late call must not count in the next
    score: int = Field(0, ge=0, le=MAX_PROBLEMS)
    done: bool = False  # the sender's clock has run out: this is their last score


class PlayerOut(BaseModel):
    id: str
    seat: int  # 1 for the host, then in order of joining
    user: UserBrief | None  # null for someone playing without an account
    host: bool
    playing: bool  # in the game under way, or the one just over; false for one who joined or came back after its start
    score: int
    here: bool  # whether their page is open now


class ChallengeOut(BaseModel):
    code: str
    settings: dict
    # open: not started yet; playing: from the start of the countdown until every last score is
    # in; finished: the scores are final (until the next round starts).
    phase: Literal["open", "playing", "finished"]
    round: int  # 1, and one more with each game after the first
    role: Role | None  # null for anyone who has not joined
    me: str | None  # the `id` of the player asking
    players: list[PlayerOut]  # by seat
    can_start: bool  # whether the one asking may start the next game now
    full: bool
    seed: int | None  # the players only, once started
    starts_in_ms: int | None  # relative, so the browsers' clocks need not agree; negative once running


class TokenOut(ChallengeOut):
    token: str | None  # null for a host with an account, who is known by that


def _ends_at(challenge: Challenge) -> datetime:
    return challenge.starts_at + timedelta(seconds=challenge.settings["duration"])


def _in_round(challenge: Challenge) -> list[ChallengePlayer]:
    if challenge.starts_at is None:
        return []
    return [player for player in challenge.players if player.round == challenge.round]


def _phase(challenge: Challenge, now: datetime) -> str:
    if challenge.starts_at is None:
        return "open"
    all_done = all(player.done for player in _in_round(challenge))
    return "finished" if all_done or now > _ends_at(challenge) + FINAL_GRACE else "playing"


def _counting(challenge: Challenge, now: datetime) -> bool:
    """Whether scores still count: from the start until a few seconds after the end. Being done does not
    close it, because the same player may have the page open twice."""
    return challenge.starts_at is not None and challenge.starts_at <= now <= _ends_at(challenge) + FINAL_GRACE


def _matches(token: str | None, expected: str | None) -> bool:
    return bool(token and expected) and secrets.compare_digest(token.encode(), expected.encode())


def _player(challenge: Challenge, user: User | None, token: str | None) -> ChallengePlayer | None:
    """Which of the players is asking, if any: by their account first, then by their token."""
    if user is not None:
        for player in challenge.players:
            if player.user_id == user.id:
                return player
    for player in challenge.players:
        # An account's place is not for another account on the same browser, which still has its token.
        if _matches(token, player.token) and (user is None or player.user_id is None):
            return player
    return None


def _here(player: ChallengePlayer, now: datetime) -> bool:
    return player.seen_at is not None and now - player.seen_at < AWAY_AFTER


def _may_start(challenge: Challenge, me: ChallengePlayer | None, now: datetime) -> bool:
    """The host starts every game. Once a game has been played and their page is closed, any player
    may start the next. Never the first: a host who is away then is most likely sending the link."""
    if me is None:
        return False
    if me.is_host or challenge.starts_at is None:
        return me.is_host
    return not any(_here(player, now) for player in challenge.players if player.is_host)


def _out(challenge: Challenge, me: ChallengePlayer | None, viewer: User | None) -> dict:
    now = utcnow()
    phase = _phase(challenge, now)
    players = challenge.players
    playing = {player.id for player in _in_round(challenge)}
    starts_at = challenge.starts_at
    return {
        "code": challenge.code,
        "settings": challenge.settings,
        "phase": phase,
        "round": challenge.round,
        "role": None if me is None else "host" if me.is_host else "player",
        "me": me.id if me else None,
        "players": [
            PlayerOut(
                id=player.id,
                seat=player.seat,
                user=UserBrief.of(player.user, sees_names(viewer)) if player.user else None,
                host=player.is_host,
                playing=player.id in playing,
                score=player.score if player.id in playing else 0,
                here=_here(player, now),
            )
            for player in players
        ],
        "can_start": phase != "playing" and len(players) > 1 and _may_start(challenge, me, now),
        "full": len(players) >= MAX_PLAYERS,
        "seed": challenge.seed if me else None,
        "starts_in_ms": round((starts_at - now).total_seconds() * 1000) if starts_at else None,
    }


async def _load(session: AsyncSession, code: str) -> Challenge:
    """The challenge and its players as the database has them now (read again if this request already had them)."""
    query = select(Challenge).where(Challenge.code == code).execution_options(populate_existing=True)
    challenge = (await session.execute(query)).scalar_one_or_none()
    if challenge is None or challenge.expires_at < utcnow():
        raise not_found("This challenge link is not valid")
    return challenge


@router.post("", response_model=TokenOut)
async def create_challenge(
    body: ChallengeIn, user: User | None = Depends(optional_user), session: AsyncSession = Depends(get_session)
):
    now = utcnow()
    expired = select(Challenge.id).where(Challenge.expires_at < now)
    await session.execute(delete(ChallengePlayer).where(ChallengePlayer.challenge_id.in_(expired)))
    await session.execute(delete(Challenge).where(Challenge.expires_at < now))
    code = new_invite_code()
    token = None if user else secrets.token_urlsafe(32)
    challenge = Challenge(code=code, settings=body.settings.as_dict(), expires_at=now + LIFETIME)
    session.add(challenge)
    await session.flush()
    host = ChallengePlayer(
        challenge_id=challenge.id, seat=1, is_host=True, token=token, user_id=user.id if user else None, seen_at=now
    )
    session.add(host)
    await session.commit()
    challenge = await _load(session, code)
    return {**_out(challenge, _player(challenge, user, token), user), "token": token}


@router.get("/{code}", response_model=ChallengeOut)
async def get_challenge(
    code: str, user: User | None = Depends(optional_user), session: AsyncSession = Depends(get_session)
):
    """What the link leads to, for whoever has it."""
    challenge = await _load(session, code)
    return _out(challenge, _player(challenge, user, None), user)


@router.patch("/{code}", response_model=ChallengeOut)
async def change_settings(
    code: str,
    body: ChangeIn,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """New settings under the same link, for as long as nobody has joined under the old ones."""
    challenge = await _load(session, code)
    me = _player(challenge, user, body.token)
    if me is None or not me.is_host:
        raise forbidden("Only the player who made this challenge can change it")
    joined = exists().where(ChallengePlayer.challenge_id == challenge.id, ChallengePlayer.is_host.is_(False))
    changed = await session.execute(
        update(Challenge).where(Challenge.id == challenge.id, ~joined).values(settings=body.settings.as_dict())
    )
    await session.commit()
    if changed.rowcount == 0:
        raise APIError(409, "already_joined", "Someone has already joined, so the settings are fixed")
    return _out(await _load(session, code), me, user)


@router.post("/{code}/join", response_model=TokenOut)
async def join_challenge(
    code: str,
    body: JoinIn | None = None,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Takes a place in the game, at any time: someone who joins while a game is under way plays the next."""
    challenge = await _load(session, code)
    token = body.token if body else None
    shown = body.settings.as_dict() if body and body.settings else None
    me = _player(challenge, user, token)
    if me is None:
        # The host can change the settings until someone joins. Nobody is held to ones they did not see.
        if shown is not None and shown != challenge.settings:
            raise SETTINGS_CHANGED
        now = utcnow()
        # The browser's own token, unless another account that used this browser already plays under it.
        used = any(_matches(token, player.token) for player in challenge.players)
        token = token if token and TOKEN.fullmatch(token) and not used else secrets.token_urlsafe(32)
        mine = ChallengePlayer.challenge_id == challenge.id
        # One statement, so that of several people joining at once only as many get in as there is room for.
        count = select(func.count()).where(mine).scalar_subquery()
        seat = select(func.coalesce(func.max(ChallengePlayer.seat), 0) + 1).where(mine).scalar_subquery()
        row = {
            "id": literal(new_id()),
            "challenge_id": literal(challenge.id),
            "seat": seat,
            "is_host": literal(False),
            "token": literal(token),
            "user_id": literal(user.id if user else None, ChallengePlayer.user_id.type),
            "round": literal(0),
            "score": literal(0),
            "done": literal(False),
            "seen_at": literal(now, UTCDateTime),
            "joined_at": literal(now, UTCDateTime),
        }
        try:
            taken = await session.execute(
                insert(ChallengePlayer).from_select(list(row), select(*row.values()).where(count < MAX_PLAYERS))
            )
        except IntegrityError:
            # The same player, joining twice at once (two tabs, or a press repeated): the first is theirs.
            await session.rollback()
            taken = None
            if user is not None:
                await session.refresh(user)  # the rollback let go of what was read of them
        if taken is not None and taken.rowcount == 0:
            raise APIError(409, "challenge_full", f"This game is full: it already has {MAX_PLAYERS} players")
        if taken is not None:
            await session.execute(
                update(Challenge).where(Challenge.id == challenge.id).values(expires_at=now + LIFETIME)
            )
        # The settings can no longer change, but may have since they were compared above.
        challenge = await _load(session, code)
        if taken is not None and shown is not None and shown != challenge.settings:
            await session.rollback()
            raise SETTINGS_CHANGED
        await session.commit()
        me = _player(challenge, user, token)
        if me is None:
            raise APIError(409, "join_failed", "Couldn't join this game. Try again")
    return {**_out(challenge, me, user), "token": me.token}


@router.post("/{code}/start", response_model=ChallengeOut)
async def start_challenge(
    code: str,
    body: TokenIn | None = None,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Starts the first game, or after one the next: new problems, and one more to `round`. Everyone
    whose page is open is in it; anyone else sits it out, and is in the next one they are there for."""
    challenge = await _load(session, code)
    me = _player(challenge, user, body.token if body else None)
    now = utcnow()
    if not _may_start(challenge, me, now):
        raise forbidden("Only the player who made this challenge can start it")
    if _phase(challenge, now) == "playing":
        return _out(challenge, me, user)  # a second press: the game is already under way
    if len(challenge.players) < 2:
        raise APIError(409, "no_opponent", "Nobody has joined this game yet")
    first = challenge.starts_at is None
    next_round = challenge.round if first else challenge.round + 1
    # Started once: of two presses at the same moment, one starts it.
    started = await session.execute(
        update(Challenge)
        .where(
            Challenge.id == challenge.id,
            Challenge.round == challenge.round,
            Challenge.starts_at.is_(None) if first else Challenge.starts_at.is_not(None),
        )
        .values(round=next_round, seed=secrets.randbits(32), starts_at=now + COUNTDOWN, expires_at=now + LIFETIME)
    )
    if started.rowcount:
        await session.execute(
            update(ChallengePlayer)
            .where(
                ChallengePlayer.challenge_id == challenge.id,
                or_(ChallengePlayer.seen_at > now - AWAY_AFTER, ChallengePlayer.id == me.id),
            )
            .values(round=next_round, score=0, done=False)
        )
    await session.commit()
    return _out(await _load(session, code), me, user)


@router.post("/{code}/sync", response_model=ChallengeOut)
async def sync_challenge(
    code: str,
    body: SyncIn,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Called over and over while the page is open: how things stand, and from a player
    also their score so far. Someone who is not playing only reads."""
    challenge = await _load(session, code)
    me = _player(challenge, user, body.token)
    if me is None:
        return _out(challenge, None, user)

    now = utcnow()
    mine = ChallengePlayer.id == me.id
    changed = False
    if me.seen_at is None or now - me.seen_at >= SEEN_EVERY:
        await session.execute(update(ChallengePlayer).where(mine).values(seen_at=now))
        changed = True
    in_this_game = body.round == challenge.round == me.round
    if in_this_game and _counting(challenge, now) and (body.score > me.score or (body.done and not me.done)):
        # Written in one statement each, against the row as it is by then: another call of this
        # player's (a second tab, a retry) or the next game's start may have come between. A score
        # only rises: a page reloaded in the middle of a game, or a tab nobody plays in, reports 0.
        this_round = (mine, ChallengePlayer.round == body.round)
        await session.execute(
            update(ChallengePlayer).where(*this_round, ChallengePlayer.score < body.score).values(score=body.score)
        )
        if body.done:
            await session.execute(update(ChallengePlayer).where(*this_round).values(done=True))
        changed = True
    if changed:
        await session.commit()
        # Other players may have written their own rows meanwhile.
        challenge = await _load(session, code)
        me = _player(challenge, user, body.token) or me
    return _out(challenge, me, user)
