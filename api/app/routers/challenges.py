"""1v1 challenges.

One player makes a challenge and sends its link; whoever opens it first can accept; neither needs
an account. The maker then starts it, and both play the same problems over the same seconds. While the
page is open each browser calls `sync` about once a second, which carries its own score up and
the other player's down.

Nothing here is saved to a match history and no record comes of it, so unlike `games` the
scores are the ones the browsers report.
"""

import re
import secrets
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import optional_user
from app.db import get_session
from app.errors import APIError, forbidden, not_found
from app.game.settings import GameSettings
from app.models import Challenge, User, utcnow
from app.routers.groups import new_invite_code
from app.schemas.user import UserBrief
from app.services.validation import MAX_PROBLEMS
from app.services.visibility import sees_names

router = APIRouter(prefix="/api/challenges", tags=["challenges"])

LIFETIME = timedelta(hours=24)  # from when it is made, and again from when it is accepted and started
COUNTDOWN = timedelta(seconds=4)  # 3, 2, 1, and a second for the other browser to hear of it
# How long after the end a last score may still arrive. Then the result stands, whoever is missing.
FINAL_GRACE = timedelta(seconds=5)
# A player not heard from for this long is taken to have left the page.
AWAY_AFTER = timedelta(seconds=10)
SEEN_EVERY = timedelta(seconds=3)  # how often that is written down

TOKEN = re.compile(r"[\w-]{43}", re.ASCII)  # 32 random bytes, as `token_urlsafe` writes them
SETTINGS_CHANGED = APIError(409, "settings_changed", "The settings have just changed. Take a look and accept again")

Role = Literal["host", "guest"]


class ChallengeIn(BaseModel):
    settings: GameSettings


class TokenIn(BaseModel):
    """Who is asking, when they have no account: the token they got on making or accepting it."""

    token: str | None = Field(None, max_length=64)


class ChangeIn(ChallengeIn, TokenIn):
    pass


class AcceptIn(TokenIn):
    """`token` is one the browser made up and kept before asking, so that a player whose answer was
    lost on the way can ask again and still be the one who accepted."""

    settings: GameSettings | None = None  # what the player was shown


class SyncIn(TokenIn):
    round: int = Field(1, ge=1, le=1_000_000)  # the game the score is from: a late call must not count in the rematch
    score: int = Field(0, ge=0, le=MAX_PROBLEMS)
    done: bool = False  # the sender's clock has run out: this is their last score


class PlayerOut(BaseModel):
    user: UserBrief | None  # null for someone playing without an account
    score: int
    here: bool  # whether their page is open now
    rematch: bool  # whether they have asked to play again


class ChallengeOut(BaseModel):
    code: str
    settings: dict
    # open: nobody has accepted; ready: waiting for the host to start; playing: from the start of
    # the countdown until both last scores are in; finished: the scores are final.
    phase: Literal["open", "ready", "playing", "finished"]
    round: int  # 1, and one more with each rematch
    role: Role | None  # which player is asking; null for anyone else
    host: PlayerOut
    guest: PlayerOut | None
    seed: int | None  # the players only, once started
    starts_in_ms: int | None  # relative, so the browsers' clocks need not agree; negative once running


class CreateOut(ChallengeOut):
    token: str | None  # null for a host with an account, who is known by that


class AcceptOut(ChallengeOut):
    token: str


def _ends_at(challenge: Challenge) -> datetime:
    return challenge.starts_at + timedelta(seconds=challenge.settings["duration"])


def _phase(challenge: Challenge, now: datetime) -> str:
    if challenge.starts_at is None:
        return "ready" if challenge.guest_token else "open"
    both_done = challenge.host_done and challenge.guest_done
    return "finished" if both_done or now > _ends_at(challenge) + FINAL_GRACE else "playing"


def _counting(challenge: Challenge, now: datetime) -> bool:
    """Whether scores still count: from the start until a few seconds after the end. Being done does not
    close it, because the same player may have the page open twice."""
    return challenge.starts_at is not None and challenge.starts_at <= now <= _ends_at(challenge) + FINAL_GRACE


def _matches(token: str | None, expected: str | None) -> bool:
    return bool(token and expected) and secrets.compare_digest(token.encode(), expected.encode())


def _role(challenge: Challenge, user: User | None, token: str | None) -> Role | None:
    if user is not None and user.id == challenge.host_user_id:
        return "host"
    if user is not None and user.id == challenge.guest_user_id:
        return "guest"
    if _matches(token, challenge.host_token):
        return "host"
    # An account's seat is not for another account on the same browser, which still has its token.
    if _matches(token, challenge.guest_token) and (user is None or challenge.guest_user_id is None):
        return "guest"
    return None


def _here(challenge: Challenge, side: Role, now: datetime) -> bool:
    seen_at = getattr(challenge, f"{side}_seen_at")
    return seen_at is not None and now - seen_at < AWAY_AFTER


def _out(challenge: Challenge, role: Role | None, viewer: User | None) -> dict:
    now = utcnow()

    def player(user: User | None, side: Role) -> PlayerOut:
        return PlayerOut(
            user=UserBrief.of(user, sees_names(viewer)) if user else None,
            score=getattr(challenge, f"{side}_score"),
            here=_here(challenge, side, now),
            rematch=getattr(challenge, f"{side}_rematch"),
        )

    starts_at = challenge.starts_at
    return {
        "code": challenge.code,
        "settings": challenge.settings,
        "phase": _phase(challenge, now),
        "round": challenge.round,
        "role": role,
        "host": player(challenge.host, "host"),
        "guest": player(challenge.guest, "guest") if challenge.guest_token else None,
        "seed": challenge.seed if role else None,
        "starts_in_ms": round((starts_at - now).total_seconds() * 1000) if starts_at else None,
    }


async def _load(session: AsyncSession, code: str) -> Challenge:
    """The challenge as the database has it now (read again if this request already had it)."""
    query = select(Challenge).where(Challenge.code == code).execution_options(populate_existing=True)
    challenge = (await session.execute(query)).scalar_one_or_none()
    if challenge is None or challenge.expires_at < utcnow():
        raise not_found("This challenge link is not valid")
    return challenge


@router.post("", response_model=CreateOut)
async def create_challenge(
    body: ChallengeIn, user: User | None = Depends(optional_user), session: AsyncSession = Depends(get_session)
):
    now = utcnow()
    await session.execute(delete(Challenge).where(Challenge.expires_at < now))
    code = new_invite_code()
    token = None if user else secrets.token_urlsafe(32)
    session.add(
        Challenge(
            code=code,
            settings=body.settings.as_dict(),
            host_user_id=user.id if user else None,
            host_token=token,
            expires_at=now + LIFETIME,
        )
    )
    await session.commit()
    return {**_out(await _load(session, code), "host", user), "token": token}


@router.get("/{code}", response_model=ChallengeOut)
async def get_challenge(
    code: str, user: User | None = Depends(optional_user), session: AsyncSession = Depends(get_session)
):
    """What the link leads to, for whoever has it."""
    challenge = await _load(session, code)
    return _out(challenge, _role(challenge, user, None), user)


@router.patch("/{code}", response_model=ChallengeOut)
async def change_settings(
    code: str,
    body: ChangeIn,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """New settings under the same link, for as long as nobody has accepted the old ones."""
    challenge = await _load(session, code)
    if _role(challenge, user, body.token) != "host":
        raise forbidden("Only the player who made this challenge can change it")
    changed = await session.execute(
        update(Challenge)
        .where(Challenge.id == challenge.id, Challenge.guest_token.is_(None))
        .values(settings=body.settings.as_dict())
    )
    await session.commit()
    if changed.rowcount == 0:
        raise APIError(409, "already_accepted", "Your opponent has already accepted, so the settings are fixed")
    return _out(await _load(session, code), "host", user)


@router.post("/{code}/accept", response_model=AcceptOut)
async def accept_challenge(
    code: str,
    body: AcceptIn | None = None,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    challenge = await _load(session, code)
    role = _role(challenge, user, body.token if body else None)
    if role == "host":
        raise APIError(409, "own_challenge", "This is your own challenge. Send the link to someone else")
    if role is None:
        # The host can change the settings until someone accepts. Nobody is held to ones they did not see.
        if body and body.settings and challenge.guest_token is None and body.settings.as_dict() != challenge.settings:
            raise SETTINGS_CHANGED
        now = utcnow()
        offered = body.token if body and body.token and TOKEN.fullmatch(body.token) else None
        # Only a free seat is taken, so of two people accepting at once one gets it.
        taken = await session.execute(
            update(Challenge)
            .where(Challenge.id == challenge.id, Challenge.guest_token.is_(None))
            .values(
                guest_token=offered or secrets.token_urlsafe(32),
                guest_user_id=user.id if user else None,
                guest_seen_at=now,
                expires_at=now + LIFETIME,
            )
        )
        if taken.rowcount == 0:
            raise APIError(409, "challenge_taken", "Someone else has already accepted this challenge")
        # The settings can no longer change, but may have since they were compared above.
        challenge = await _load(session, code)
        if body and body.settings and body.settings.as_dict() != challenge.settings:
            await session.rollback()
            raise SETTINGS_CHANGED
        await session.commit()
    return {**_out(challenge, "guest", user), "token": challenge.guest_token}


@router.post("/{code}/start", response_model=ChallengeOut)
async def start_challenge(
    code: str,
    body: TokenIn | None = None,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    challenge = await _load(session, code)
    if _role(challenge, user, body.token if body else None) != "host":
        raise forbidden("Only the player who made this challenge can start it")
    if challenge.guest_token is None:
        raise APIError(409, "no_opponent", "Nobody has accepted this challenge yet")
    now = utcnow()
    # Started once: a second press answers with the game already under way.
    await session.execute(
        update(Challenge)
        .where(Challenge.id == challenge.id, Challenge.starts_at.is_(None))
        .values(seed=secrets.randbits(32), starts_at=now + COUNTDOWN, expires_at=now + LIFETIME)
    )
    await session.commit()
    return _out(await _load(session, code), "host", user)


@router.post("/{code}/rematch", response_model=ChallengeOut)
async def rematch(
    code: str,
    body: TokenIn,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Asks for another game with the same opponent and settings. It starts, with new problems,
    as soon as both have asked."""
    challenge = await _load(session, code)
    role = _role(challenge, user, body.token)
    if role is None:
        raise forbidden("Only the two players can ask for a rematch")
    now = utcnow()
    if _phase(challenge, now) != "finished":
        # Already under way (a second press), or not over yet.
        return _out(challenge, role, user)
    other: Role = "guest" if role == "host" else "host"
    this_round = (Challenge.id == challenge.id, Challenge.round == challenge.round)
    asked = {f"{role}_rematch": True}
    if not _here(challenge, other, now):
        asked[f"{other}_rematch"] = False  # they asked and then left: they are asked again
    await session.execute(update(Challenge).where(*this_round).values(asked))
    # Both have asked: of two presses at the same moment, one starts it.
    await session.execute(
        update(Challenge)
        .where(*this_round, Challenge.host_rematch.is_(True), Challenge.guest_rematch.is_(True))
        .values(
            round=Challenge.round + 1,
            seed=secrets.randbits(32),
            starts_at=now + COUNTDOWN,
            expires_at=now + LIFETIME,
            host_score=0,
            host_done=False,
            host_rematch=False,
            guest_score=0,
            guest_done=False,
            guest_rematch=False,
        )
    )
    await session.commit()
    return _out(await _load(session, code), role, user)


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
    role = _role(challenge, user, body.token)
    if role is None:
        return _out(challenge, None, user)

    now = utcnow()
    mine = Challenge.id == challenge.id
    changed = False
    seen_at = getattr(challenge, f"{role}_seen_at")
    if seen_at is None or now - seen_at >= SEEN_EVERY:
        await session.execute(update(Challenge).where(mine).values({f"{role}_seen_at": now}))
        changed = True
    score, done = getattr(challenge, f"{role}_score"), getattr(challenge, f"{role}_done")
    if _counting(challenge, now) and (body.score > score or (body.done and not done)):
        # Written in one statement each, against the row as it is by then: another call of this
        # player's (a second tab, a retry) or a rematch may have come between. A score only
        # rises: a page reloaded in the middle of a game, or a tab nobody plays in, reports 0.
        this_round = (mine, Challenge.round == body.round)
        score_column = getattr(Challenge, f"{role}_score")
        await session.execute(
            update(Challenge).where(*this_round, score_column < body.score).values({f"{role}_score": body.score})
        )
        if body.done:
            await session.execute(update(Challenge).where(*this_round).values({f"{role}_done": True}))
        changed = True
    if changed:
        await session.commit()
        # The other player may have written their half of the row meanwhile.
        challenge = await _load(session, code)
    return _out(challenge, role, user)
