"""Which problems a player is given to practice, and how the shared pool is made and kept."""

import asyncio
from datetime import timedelta

import pytest
from sqlalchemy import select, text
from sqlalchemy.dialects import sqlite

from app.db import SessionLocal, engine
from app.models import Game, utcnow
from app.services import training
from app.services.stats import ranked_games
from app.services.training import SharedPool, Tally, rank_pool, read_history, training_lists
from tests.conftest import auth
from tests.helpers import add_game, utc

EMPTY = {"add": [], "sub": [], "mul": [], "div": []}


def solve(op: str, a: int, b: int, ms: int) -> dict:
    return {"op": op, "a": a, "b": b, "ms": ms}


def ordinary(op: str, count: int, ms: int = 1000) -> list[dict]:
    """`count` different problems that set a player's usual time for `op`."""
    return [solve(op, 2, 1000 + i, ms) for i in range(count)]


async def save(user, problems: list[dict], finished_at=None, *, ranked=True) -> None:
    game = await add_game(user, 1, finished_at or utc(2026, 6, 1))
    async with SessionLocal() as session:
        row = await session.get(Game, game.id)
        row.problems, row.is_ranked = problems, ranked
        await session.commit()


@pytest.fixture(autouse=True)
def pool(monkeypatch):
    fresh = SharedPool()
    monkeypatch.setattr(training, "shared_pool", fresh)
    return fresh


async def fetch(client, user) -> dict:
    r = await client.get("/api/training", headers=auth(user))
    assert r.status_code == 200, r.text
    return r.json()


def test_slow_is_against_the_median_of_the_same_operation():
    history = read_history([ordinary("add", 20), ordinary("div", 20, ms=3000), [solve("add", 47, 38, 1500)]])
    assert history.usual == {"add": 1000, "div": 3000}
    lists = training_lists(history, EMPTY)
    # 1.5s is slow for this player's addition, though quicker than any of their divisions.
    assert lists["own"] == [{"op": "add", "a": 47, "b": 38, "ms": 1500, "slow": True}]


def test_own_problems_are_slowest_first_and_marked_below_the_limit():
    history = read_history(
        [ordinary("mul", 21), [solve("mul", 7, 8, 1499), solve("mul", 12, 9, 4000), solve("mul", 6, 7, 900)]]
    )
    own = training_lists(history, EMPTY)["own"]
    assert [(p["a"], p["b"], p["slow"]) for p in own] == [(12, 9, True), (7, 8, False)]


def test_a_repeated_problem_uses_its_average_and_order_matters():
    history = read_history(
        [ordinary("mul", 21), [solve("mul", 12, 9, 3000), solve("mul", 12, 9, 2000), solve("mul", 9, 12, 5000)]]
    )
    assert history.times["mul", 12, 9] == 2500
    assert history.times["mul", 9, 12] == 5000


def test_a_time_over_ten_times_the_usual_is_ignored():
    history = read_history([ordinary("add", 21), [solve("add", 5, 5, 10_001), solve("add", 6, 6, 10_000)]])
    assert ("add", 5, 5) not in history.times and ("add", 6, 6) in history.times
    assert ("add", 5, 5) in history.seen  # it is still no new problem


def test_an_operation_needs_twenty_solves():
    history = read_history([ordinary("add", 20), ordinary("mul", 12), [solve("mul", 12, 9, 9000)]])
    lists = training_lists(history, {**EMPTY, "mul": [("mul", 3, 3)]})
    assert lists["needed"] == {"add": 0, "sub": 20, "mul": 7, "div": 20}
    assert lists["usual"] == {"add": 1000, "sub": None, "mul": None, "div": None}
    assert lists["own"] == [] and lists["shared"] == []


def test_the_slow_count_is_not_cut_with_the_list():
    history = read_history([ordinary("mul", 200), [solve("mul", 3, i, 2000) for i in range(120)]])
    lists = training_lists(history, EMPTY)
    assert len(lists["own"]) == training.OWN_LIMIT and lists["slow_count"] == {"add": 0, "sub": 0, "mul": 120, "div": 0}


def tally(times: dict[tuple[int, int], list[int]]) -> Tally:
    """Players whose usual multiplication takes 1s, and what each of them took for some problems."""
    result = Tally()
    for player in range(max(len(ms) for ms in times.values())):
        own = [solve("mul", a, b, ms[player]) for (a, b), ms in times.items() if player < len(ms)]
        result.add(read_history([ordinary("mul", 41), own]))
    return result


def test_pool_ranks_several_players_over_one():
    pool = rank_pool(tally({(1, 1): [3000], (4, 4): [9000], (2, 2): [2500] * 6, (3, 3): [1400] * 9}))
    # Not even an answer that took nine times as long as usual outranks six slow players.
    assert pool["mul"] == [("mul", 2, 2), ("mul", 1, 1), ("mul", 4, 4)]


def test_one_distracted_player_does_not_make_a_problem_hard():
    assert rank_pool(tally({(6, 7): [9000, 1000, 1000, 1000, 1000, 1000]}))["mul"] == []


async def test_a_players_latest_games_are_found_by_their_own_index(make_user):
    query = select(Game.problems).where(*ranked_games("x")).order_by(Game.finished_at.desc()).limit(50)
    sql = str(query.compile(dialect=sqlite.dialect(), compile_kwargs={"literal_binds": True}))
    async with SessionLocal() as session:
        plan = (await session.execute(text(f"EXPLAIN QUERY PLAN {sql}"))).all()
    assert "ix_games_user_ranked_finished" in plan[0][3]


def test_shared_problems_leave_out_what_the_player_solved_before_the_limit():
    history = read_history([ordinary("mul", 20)])
    keys = [("mul", 2, 1000 + i) for i in range(20)] + [("mul", 3, i) for i in range(150)]
    shared = training_lists(history, {**EMPTY, "mul": keys})["shared"]
    assert len(shared) == training.SHARED_LIMIT and all(p["a"] == 3 for p in shared)


async def test_signed_out_is_refused(client):
    assert (await client.get("/api/training")).status_code == 401


async def test_new_player_has_everything_locked(client, make_user, pool):
    body = await fetch(client, await make_user("alice"))
    assert body["needed"] == {"add": 20, "sub": 20, "mul": 20, "div": 20}
    assert body["own"] == [] and body["shared"] == []
    await pool.task


async def test_only_the_last_fifty_ranked_games_count(client, make_user, pool):
    alice = await make_user("alice")
    await save(alice, [solve("add", 1, 1, 5000)], utc(2026, 5, 1))  # the 51st game back
    await save(alice, [solve("add", 2, 2, 5000)], utc(2026, 6, 9), ranked=False)
    for i in range(training.GAMES):
        await save(alice, [solve("add", 3, 100 + i, 1000)], utc(2026, 6, 1) + timedelta(minutes=i))
    body = await fetch(client, alice)
    assert body["usual"]["add"] == 1000 and body["own"] == []
    await pool.task


async def test_pool_is_other_players_slow_problems(client, make_user, pool):
    alice, bob = await make_user("alice"), await make_user("bob")
    await save(alice, [*ordinary("mul", 21), solve("mul", 12, 9, 4000)])
    await save(bob, [*ordinary("mul", 21, ms=3000), solve("mul", 7, 86, 9000), solve("mul", 5, 5, 4000)])

    body = await fetch(client, alice)  # the first visit, which waits for the pool
    # 5 × 5 was slower than anything of alice's, but ordinary for bob.
    assert body["shared"] == [{"op": "mul", "a": 7, "b": 86}]
    assert [(p["a"], p["b"]) for p in body["own"]] == [(12, 9)]


async def test_pool_is_empty_for_the_only_player(client, make_user, pool):
    alice = await make_user("alice")
    await save(alice, [*ordinary("mul", 21), solve("mul", 12, 9, 4000)])
    await fetch(client, alice)
    await pool.task
    assert (await fetch(client, alice))["shared"] == []


async def test_pool_is_rebuilt_once_an_hour_and_never_twice_at_once(client, make_user, pool, clock):
    alice = await make_user("alice")
    pool.refresh()
    first = pool.task
    pool.refresh()
    assert pool.task is first  # still running
    await first
    await fetch(client, alice)
    assert pool.task is first  # and now fresh

    clock.shift(timedelta(minutes=59))
    await fetch(client, alice)
    assert pool.task is first
    clock.shift(timedelta(minutes=1))
    await fetch(client, alice)
    assert pool.task is not first
    await pool.task


async def test_a_visit_does_not_wait_long_for_the_first_pool(client, make_user, pool, monkeypatch):
    release = asyncio.Event()

    async def slow_rebuild():
        await release.wait()
        pool.built_at = utcnow()

    monkeypatch.setattr(pool, "_rebuild", slow_rebuild)
    monkeypatch.setattr(training, "FIRST_BUILD_WAIT", 0.01)
    alice = await make_user("alice")
    assert (await asyncio.wait_for(fetch(client, alice), timeout=1))["shared"] == []
    assert not pool.task.done()  # it goes on without the visitor
    release.set()
    await pool.task
    assert not pool.task.cancelled()


async def test_a_waiting_visit_holds_no_connection(client, make_user, pool, monkeypatch):
    """Enough visits at once would otherwise hold them all, and the build they wait for needs one."""
    held = []

    async def rebuild():
        held.append(engine.pool.checkedout())

    monkeypatch.setattr(pool, "_rebuild", rebuild)
    await fetch(client, await make_user("alice"))
    assert held == [0]


async def test_an_old_pool_is_served_without_waiting(client, make_user, pool, monkeypatch, clock):
    alice = await make_user("alice")
    await save(alice, ordinary("mul", 20))
    pool.problems, pool.built_at = {**EMPTY, "mul": [("mul", 7, 86)]}, utcnow()
    clock.shift(timedelta(hours=2))
    release = asyncio.Event()
    monkeypatch.setattr(pool, "_rebuild", release.wait)
    body = await asyncio.wait_for(fetch(client, alice), timeout=1)
    assert body["shared"] == [{"op": "mul", "a": 7, "b": 86}] and not pool.task.done()
    release.set()
    await pool.task


async def test_a_failed_rebuild_keeps_the_old_pool(pool, monkeypatch):
    pool.problems = {**EMPTY, "mul": [("mul", 7, 86)]}

    def broken():
        raise RuntimeError("no database")

    monkeypatch.setattr(training, "SessionLocal", broken)
    pool.refresh()
    await pool.task
    assert pool.problems["mul"] == [("mul", 7, 86)] and pool.built_at is None
