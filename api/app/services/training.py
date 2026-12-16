"""What a player should practice, worked out from the solve times of ranked games.

A player's "usual" is their median time for an operation, and a problem is slow against that,
never against another operation or another player. A player trains on their own slow problems
first; the shared pool (problems that other players were slow on) fills the rest of a round.
Nothing here is stored: a player's own list is worked out on each visit, and the pool is kept in
memory and rebuilt at most once an hour, when someone asks for it.
"""

import asyncio
import logging
import time
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from statistics import fmean, median

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import SessionLocal
from app.game.settings import OPS
from app.models import Game, utcnow
from app.services.stats import ranked_games

GAMES = 50  # how many of a player's last ranked games count
MIN_SOLVED = 20  # solves of an operation before its usual time means anything
SLOW = 1.5  # times the usual; web/lib/training.ts has the same number for the report
WALKED_AWAY = 10  # a time this many times the usual was not spent on the problem
OWN_LIMIT = 100  # per operation
SHARED_LIMIT = 100  # per operation
POOL_AGE = timedelta(hours=1)
FIRST_BUILD_WAIT = 2  # seconds a visit waits for the pool when there is no old one to use meanwhile
# A problem's rank in the pool counts this many extra players who found it ordinary, so that one
# slow answer does not outrank a problem several players were slow on.
PRIOR_PLAYERS = 2
POOL_RATIO_CAP = 3  # and no player counts for more than this, however long one answer took them

# Uvicorn's own logger: the app sets up no logging, so an `info` line on any other is not printed.
log = logging.getLogger("uvicorn.error")

Key = tuple[str, int, int]  # (op, a, b)


@dataclass
class History:
    """One player's recent ranked games, problem by problem."""

    solved: dict[str, int]  # how many of each operation
    usual: dict[str, float]  # only the operations with enough solves
    times: dict[Key, float] = field(default_factory=dict)  # the average, for those operations
    seen: set[Key] = field(default_factory=set)

    def ratio(self, key: Key) -> float:
        return self.times[key] / self.usual[key[0]]


def read_history(games: Iterable[list[dict]]) -> History:
    by_op: dict[str, list[int]] = {op: [] for op in OPS}
    by_problem: dict[Key, list[int]] = defaultdict(list)
    for problems in games:
        for p in problems:
            by_op[p["op"]].append(p["ms"])
            by_problem[p["op"], p["a"], p["b"]].append(p["ms"])

    # At least 1 ms, so that it can be divided by.
    usual = {op: max(1, median(times)) for op, times in by_op.items() if len(times) >= MIN_SOLVED}
    history = History(solved={op: len(times) for op, times in by_op.items()}, usual=usual, seen=set(by_problem))
    for key, times in by_problem.items():
        if key[0] in usual:
            attentive = [ms for ms in times if ms <= WALKED_AWAY * usual[key[0]]]
            if attentive:
                history.times[key] = fmean(attentive)
    return history


class Tally:
    """How players' times on each problem compare with their usual: a sum and a count for each, so
    that it takes no more memory as more players are added."""

    def __init__(self) -> None:
        self.problems: dict[Key, tuple[float, int]] = {}

    def add(self, history: History) -> None:
        for key in history.times:
            total, players = self.problems.get(key, (0, 0))
            self.problems[key] = (total + min(history.ratio(key), POOL_RATIO_CAP), players + 1)


def rank_pool(tally: Tally) -> dict[str, list[Key]]:
    """The problems players were slow on, hardest first."""
    ranked = sorted(
        (-(total + PRIOR_PLAYERS) / (players + PRIOR_PLAYERS), key)
        for key, (total, players) in tally.problems.items()
        if total / players >= SLOW
    )
    pool: dict[str, list[Key]] = {op: [] for op in OPS}
    for _, key in ranked:
        pool[key[0]].append(key)
    return pool


async def recent_problems(session: AsyncSession, user_id: str) -> list[list[dict]]:
    query = (
        select(Game.problems)
        .where(*ranked_games(user_id))
        .order_by(Game.finished_at.desc(), Game.id.desc())
        .limit(GAMES)
    )
    return list((await session.execute(query)).scalars())


class SharedPool:
    """One per process, and the API is one process. The old pool is served while a new one is
    built, so only the first build after a start is waited for, and not for long."""

    def __init__(self) -> None:
        self.problems: dict[str, list[Key]] = {op: [] for op in OPS}
        self.built_at: datetime | None = None
        self.task: asyncio.Task | None = None

    def refresh(self) -> None:
        """Starts a rebuild if the pool is old and none is running. There is no `await` between
        the check and the start, so two requests cannot both start one."""
        running = self.task is not None and not self.task.done()
        fresh = self.built_at is not None and utcnow() - self.built_at < POOL_AGE
        if not running and not fresh:
            self.task = asyncio.create_task(self._rebuild())

    async def current(self) -> dict[str, list[Key]]:
        """The pool to use now, which is empty if the first build fails or takes too long."""
        self.refresh()
        if self.built_at is None and self.task is not None:
            # `wait` leaves the build running when the time is up, or when this visitor has gone.
            await asyncio.wait({self.task}, timeout=FIRST_BUILD_WAIT)
        return self.problems

    async def _rebuild(self) -> None:
        try:
            began = time.perf_counter()
            tally = Tally()
            async with SessionLocal() as session:
                players = list(
                    (await session.execute(select(Game.user_id).where(Game.is_ranked.is_(True)).distinct())).scalars()
                )
            # One player at a time: only their games are in memory, and requests that are
            # waiting get their turn in between.
            for user_id in players:
                async with SessionLocal() as session:
                    history = read_history(await recent_problems(session, user_id))
                tally.add(history)
                await asyncio.sleep(0)
            self.problems = rank_pool(tally)
            self.built_at = utcnow()
            count = sum(len(keys) for keys in self.problems.values())
            took = (time.perf_counter() - began) * 1000
            log.info("Training pool: %d problems from %d players in %.0f ms", count, len(players), took)
        except Exception:
            log.exception("Could not rebuild the training pool")  # the old one stays; the next visit tries again


shared_pool = SharedPool()


def training_lists(history: History, pool: dict[str, list[Key]]) -> dict:
    """What the browser builds its rounds from. `own` holds problems slower than the player's
    usual, and `slow` marks those that were slow enough to come before the shared ones; `slow_count`
    is how many there are of them, sent or not."""
    own, shared = [], []
    slow_count = dict.fromkeys(OPS, 0)
    for op in history.usual:
        keys = [key for key in history.times if key[0] == op and history.ratio(key) > 1]
        keys.sort(key=lambda key: (-history.ratio(key), key))
        slow_count[op] = sum(history.ratio(key) >= SLOW for key in keys)
        own += [
            {"op": op, "a": a, "b": b, "ms": round(history.times[op, a, b]), "slow": history.ratio((op, a, b)) >= SLOW}
            for _, a, b in keys[:OWN_LIMIT]
        ]
        unseen = [key for key in pool[op] if key not in history.seen]
        shared += [{"op": op, "a": a, "b": b} for _, a, b in unseen[:SHARED_LIMIT]]
    return {
        "usual": {op: round(history.usual[op]) if op in history.usual else None for op in OPS},
        "needed": {op: max(0, MIN_SOLVED - history.solved[op]) for op in OPS},
        "slow_count": slow_count,
        "own": own,
        "shared": shared,
    }
