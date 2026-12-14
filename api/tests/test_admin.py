"""The admin dashboard's API: who may open it, and what it counts."""

import pytest

from app.config import get_settings
from tests.conftest import auth
from tests.helpers import add_game, utc
from tests.test_stats import CUSTOM


@pytest.fixture(autouse=True)
def _admin_is_arnav(monkeypatch):
    monkeypatch.setattr(get_settings(), "admin_username", "Arnav")


async def test_only_the_admin_gets_in(client, make_user, clock):
    arnav, bob = await make_user("arnav"), await make_user("bob")
    missing = (await client.get("/api/admin/nothing-here")).json()
    for path in ("/api/admin/users", "/api/admin/activity"):
        assert (await client.get(path)).status_code == 404
        assert (await client.get(path, headers=auth(bob))).json() == missing  # as if it were not there
        assert (await client.get(path, headers=auth(bob))).status_code == 404
        assert (await client.get(path, headers=auth(arnav))).status_code == 200

    assert (await client.get("/api/me", headers=auth(arnav))).json()["is_admin"] is True
    assert (await client.get("/api/me", headers=auth(bob))).json()["is_admin"] is False


async def test_nobody_is_admin_when_none_is_named(client, make_user, clock, monkeypatch):
    monkeypatch.setattr(get_settings(), "admin_username", "")
    arnav = await make_user("arnav")
    assert (await client.get("/api/admin/users", headers=auth(arnav))).status_code == 404
    assert (await client.get("/api/me", headers=auth(arnav))).json()["is_admin"] is False


async def test_users_last_played_first_without_the_admin(client, make_user, clock):
    # The clock reads 2026-06-15 16:00 UTC: June 15 in New York, already June 16 in Tokyo.
    arnav = await make_user("arnav")
    bob = await make_user("bob")
    cho = await make_user("cho", timezone="Asia/Tokyo")
    await make_user("dee")  # never played
    eve = await make_user("eve")

    await add_game(arnav, 80, utc(2026, 6, 15, 15))  # the admin's own games are left out
    await add_game(bob, 40, utc(2026, 6, 15, 14))  # today
    await add_game(bob, 99, utc(2026, 6, 15, 15), settings=CUSTOM)  # today; custom, so no record
    await add_game(bob, 55, utc(2026, 6, 10, 15))
    for hour in (10, 11, 12):  # more games this week than bob, but bob played last
        await add_game(cho, 20, utc(2026, 6, 12, hour))
    await add_game(bob, 30, utc(2026, 5, 1, 15))  # long ago
    await add_game(cho, 60, utc(2026, 6, 15, 14))  # 23:00 on June 15 in Tokyo: yesterday there
    await add_game(eve, 70, utc(2026, 6, 1, 15))  # two weeks ago

    r = await client.get("/api/admin/users", headers=auth(arnav))
    rows = {row["user"]["username"]: row for row in r.json()["users"]}
    assert list(rows) == ["bob", "cho", "eve", "dee"]
    bob_row = rows["bob"]
    assert (bob_row["games"], bob_row["week_games"], bob_row["pb"]) == (4, 3, 55)
    assert bob_row["last_played_at"].startswith("2026-06-15T15:00:00")
    # Its last game was at 23:00 on June 15 in Tokyo, where it is now June 16: still within 7 days.
    assert (rows["cho"]["games"], rows["cho"]["week_games"]) == (4, 4)
    assert (rows["eve"]["week_games"], rows["eve"]["pb"]) == (0, 70)
    assert rows["dee"] == {**rows["dee"], "games": 0, "week_games": 0, "pb": None, "last_played_at": None}


async def test_activity_counts_everyone_but_the_admin_by_day(client, make_user, clock):
    arnav = await make_user("arnav", timezone="UTC")
    bob = await make_user("bob", timezone="UTC")
    cho = await make_user("cho", timezone="UTC")
    await add_game(arnav, 80, utc(2026, 6, 15, 9))
    await add_game(bob, 40, utc(2026, 6, 15, 9))
    await add_game(cho, 50, utc(2026, 6, 15, 10), settings=CUSTOM)
    await add_game(bob, 40, utc(2026, 6, 9, 9))
    await add_game(bob, 40, utc(2026, 6, 8, 9))  # outside 7 days, inside 30

    week = (await client.get("/api/admin/activity?range=7d", headers=auth(arnav))).json()
    assert [day["date"] for day in week["days"]] == [f"2026-06-{d:02d}" for d in range(9, 16)]
    assert [day["games"] for day in week["days"]] == [1, 0, 0, 0, 0, 0, 2]
    # June 15: bob's ranked game and cho's custom one, so two players; the admin's is not there.
    assert week["days"][-1] == {**week["days"][-1], "ranked": 1, "custom": 1, "players": 2}
    assert week["days"][0] == {**week["days"][0], "ranked": 1, "custom": 0, "players": 1}

    month = (await client.get("/api/admin/activity", headers=auth(arnav))).json()
    assert (month["range"], len(month["days"]), sum(day["games"] for day in month["days"])) == ("30d", 30, 4)
    quarter = (await client.get("/api/admin/activity?range=90d", headers=auth(arnav))).json()
    assert len(quarter["days"]) == 90
    assert (await client.get("/api/admin/activity?range=1y", headers=auth(arnav))).status_code == 422


async def test_users_say_when_they_signed_up(client, make_user, clock):
    arnav = await make_user("arnav")
    await make_user("dee", created_at=utc(2026, 6, 12, 3))
    rows = (await client.get("/api/admin/users", headers=auth(arnav))).json()["users"]
    assert rows[0]["created_at"].startswith("2026-06-12T03:00:00")


async def test_the_chart_ends_on_the_players_latest_today_not_the_admins(client, make_user, clock):
    # 16:00 UTC on June 15 is already June 16 for the admin on Kiritimati, and still June 15
    # for the only player.
    arnav = await make_user("arnav", timezone="Pacific/Kiritimati")
    bob = await make_user("bob")
    await add_game(bob, 40, utc(2026, 6, 9, 15))  # the first of bob's last 7 days

    week = (await client.get("/api/admin/activity?range=7d", headers=auth(arnav))).json()["days"]
    assert (week[0]["date"], week[0]["games"], week[-1]["date"]) == ("2026-06-09", 1, "2026-06-15")
    rows = (await client.get("/api/admin/users", headers=auth(arnav))).json()["users"]
    assert rows[0]["week_games"] == 1
