"""Which problems a player is given to practise, and how the shared pool is made and kept."""

from datetime import timedelta

import pytest

from app.db import SessionLocal
from app.models import Game
from app.services import training
from app.services.training import SharedPool, rank_pool, read_history, training_lists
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


def test_pool_ranks_several_players_over_one():
    pool = rank_pool({("mul", 1, 1): [3.0], ("mul", 2, 2): [2.5] * 6, ("mul", 3, 3): [1.4] * 9, ("add", 4, 4): [1.5]})
    assert pool["mul"] == [("mul", 2, 2), ("mul", 1, 1)]
    assert pool["add"] == [("add", 4, 4)]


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

    assert (await fetch(client, alice))["shared"] == []  # not built yet, and not waited for
    await pool.task
    body = await fetch(client, alice)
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
    await fetch(client, alice)
    first = pool.task
    pool.refresh()
    assert pool.task is first
    await first

    clock.shift(timedelta(minutes=59))
    await fetch(client, alice)
    assert pool.task is first
    clock.shift(timedelta(minutes=1))
    await fetch(client, alice)
    assert pool.task is not first
    await pool.task


async def test_a_failed_rebuild_keeps_the_old_pool(pool, monkeypatch):
    pool.problems = {**EMPTY, "mul": [("mul", 7, 86)]}

    def broken():
        raise RuntimeError("no database")

    monkeypatch.setattr(training, "SessionLocal", broken)
    pool.refresh()
    await pool.task
    assert pool.problems["mul"] == [("mul", 7, 86)] and pool.built_at is None
