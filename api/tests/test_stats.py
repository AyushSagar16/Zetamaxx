"""Stats against hand-computed fixtures, including the timezone and daylight-saving cases."""

from datetime import date, timedelta

import pytest

from app.services import score_range, stats
from tests.conftest import auth
from tests.helpers import add_game, utc

CUSTOM = {
    "duration": 30,
    "ops": {"add": True, "sub": False, "mul": False, "div": False},
    "add": {"a": [1, 9], "b": [1, 9]},
    "mul": {"a": [2, 12], "b": [2, 100]},
}


async def get_stats(client, user, viewer=None):
    r = await client.get(f"/api/users/{user.username}/stats", headers=auth(viewer or user))
    assert r.status_code == 200, r.text
    return r.json()


async def test_empty_profile(client, make_user, clock):
    alice = await make_user("alice")
    body = await get_stats(client, alice)
    assert body["is_self"] is True
    assert body["pb"] is None and body["games"] == 0 and body["total_games"] == 0 and body["recent_avg"] is None
    assert body["improvement"] is None and body["streak"] == 0 and body["last_played"] is None

    series = await client.get("/api/users/alice/series", headers=auth(alice))
    assert series.json()["points"] == []
    activity = await client.get("/api/users/alice/activity", headers=auth(alice))
    assert activity.json()["total"] == 0 and len(activity.json()["days"]) == 365


async def test_pb_recent_average_and_count(client, make_user, clock):
    alice = await make_user("alice")
    # 12 ranked games, oldest first. The last 10 are 22..40 step 2 (mean 31).
    scores = [50, 10, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40]
    for i, score in enumerate(scores):
        await add_game(alice, score, utc(2026, 6, 1, 15) + timedelta(hours=i))
    # Custom games never touch the scores: only how many games there are and when the last one was.
    await add_game(alice, 99, utc(2026, 6, 2, 15), settings=CUSTOM)

    body = await get_stats(client, alice)
    assert body["pb"] == 50 and body["games"] == 12 and body["total_games"] == 13
    assert body["recent_avg"] == 31.0
    assert body["last_played"] == "2026-06-02T11:00:00"  # the custom game, 15:00 UTC in EDT


async def test_custom_games_count_for_activity_and_streak_but_not_for_scores(client, make_user, clock):
    alice = await make_user("alice", timezone="UTC")
    await add_game(alice, 40, utc(2026, 6, 13, 12))  # ranked, two days ago
    await add_game(alice, 90, utc(2026, 6, 14, 12), settings=CUSTOM)
    await add_game(alice, 95, utc(2026, 6, 15, 9), settings=CUSTOM)  # today

    body = await get_stats(client, alice)
    assert (body["pb"], body["games"], body["recent_avg"]) == (40, 1, 40.0)
    assert (body["total_games"], body["streak"]) == (3, 3)  # the two custom days keep the streak going

    series = (await client.get("/api/users/alice/series", headers=auth(alice))).json()
    assert [p["score"] for p in series["points"]] == [40]
    activity = (await client.get("/api/users/alice/activity", headers=auth(alice))).json()
    assert activity["total"] == 3
    assert [d["games"] for d in activity["days"][-3:]] == [1, 1, 1]


async def test_profile_with_only_custom_games(client, make_user, clock):
    alice = await make_user("alice", timezone="UTC")
    await add_game(alice, 90, utc(2026, 6, 14, 12), settings=CUSTOM)
    await add_game(alice, 95, utc(2026, 6, 15, 9), settings=CUSTOM)

    body = await get_stats(client, alice)
    assert (body["pb"], body["games"], body["recent_avg"], body["improvement"]) == (None, 0, None, None)
    assert (body["total_games"], body["streak"], body["last_played"]) == (2, 2, "2026-06-15T09:00:00")
    for span in ("games", "30d", "90d"):
        series = await client.get("/api/users/alice/series", params={"range": span}, headers=auth(alice))
        assert series.json()["points"] == []


async def test_improvement_ignores_custom_games(client, make_user, clock):
    alice = await make_user("alice")
    now = utc(2026, 6, 15, 16)  # the frozen clock
    # The same ranked games as the test below (20 then, 24 now), with custom games on both sides.
    for i, score in enumerate([18, 20, 22]):
        await add_game(alice, score, now - timedelta(days=40) + timedelta(minutes=i))
    await add_game(alice, 99, now - timedelta(days=39), settings=CUSTOM)
    for i in range(2):
        await add_game(alice, 30, now - timedelta(days=2) + timedelta(minutes=i))
    await add_game(alice, 99, now - timedelta(days=1), settings=CUSTOM)
    body = await get_stats(client, alice)
    assert (body["recent_avg"], body["improvement"]) == (24.0, 4.0)


async def test_improvement_compares_with_30_days_ago(client, make_user, clock):
    alice = await make_user("alice")
    now = utc(2026, 6, 15, 16)  # the frozen clock
    # 40 days ago: three games averaging 20.
    for i, score in enumerate([18, 20, 22]):
        await add_game(alice, score, now - timedelta(days=40) + timedelta(minutes=i))
    assert (await get_stats(client, alice))["improvement"] == 0.0  # nothing newer yet

    # This week: two games of 30. Recent average is now (18+20+22+30+30)/5 = 24.
    for i in range(2):
        await add_game(alice, 30, now - timedelta(days=2) + timedelta(minutes=i))
    body = await get_stats(client, alice)
    assert body["recent_avg"] == 24.0
    assert body["improvement"] == 4.0  # 24 now vs 20 as of 30 days ago


async def test_improvement_is_null_without_history_30_days_back(client, make_user, clock):
    alice = await make_user("alice")
    await add_game(alice, 30, utc(2026, 6, 14, 16))
    assert (await get_stats(client, alice))["improvement"] is None


async def test_daily_series_and_rolling_average(client, make_user, clock):
    alice = await make_user("alice", timezone="UTC")
    # Day 1: 10, 20   Day 2: 30   Day 4: 40, 50, 60, 70, 80
    games = [(10, 10), (10, 20), (11, 30), (13, 40), (13, 50), (13, 60), (13, 70), (13, 80)]
    for i, (day, score) in enumerate(games):
        await add_game(alice, score, utc(2026, 6, day, 12, i))

    r = await client.get("/api/users/alice/series", params={"range": "30d"}, headers=auth(alice))
    body = r.json()
    assert body["to"] == "2026-06-15" and body["from"] == "2026-05-17"
    assert body["points"] == [
        {"date": "2026-06-10", "best": 20, "avg": 15.0, "games": 2, "rolling_avg": 15.0},
        {"date": "2026-06-11", "best": 30, "avg": 30.0, "games": 1, "rolling_avg": 20.0},
        # After the 8th game the window is the last 7: 20..80, mean 50.
        {"date": "2026-06-13", "best": 80, "avg": 60.0, "games": 5, "rolling_avg": 50.0},
    ]


async def test_series_range_keeps_rolling_history(client, make_user, clock):
    alice = await make_user("alice", timezone="UTC")
    await add_game(alice, 10, utc(2026, 1, 5, 12))  # long before the 30-day window
    await add_game(alice, 30, utc(2026, 6, 14, 12))
    r = await client.get("/api/users/alice/series", params={"range": "30d"}, headers=auth(alice))
    # Only the recent day is in range, but its rolling mean still includes the old game.
    assert r.json()["points"] == [{"date": "2026-06-14", "best": 30, "avg": 30.0, "games": 1, "rolling_avg": 20.0}]
    assert r.json()["per"] == "day"
    for unsupported in ("7d", "2w", "1y", "all"):
        bad = await client.get("/api/users/alice/series", params={"range": unsupported}, headers=auth(alice))
        assert bad.status_code == 422


async def test_games_series_has_one_point_for_each_of_the_last_25_games(client, make_user, clock):
    alice = await make_user("alice", timezone="America/New_York")
    # 28 games scoring 1 to 28: three long ago, then 25 a minute apart late on Jun 14 (New York).
    for score in (1, 2, 3):
        await add_game(alice, score, utc(2026, 1, score, 15))
    for score in range(4, 29):
        await add_game(alice, score, utc(2026, 6, 15, 1, score))

    # The default range is the last 25 games, however long ago they were played.
    body = (await client.get("/api/users/alice/series", headers=auth(alice))).json()
    assert (body["range"], body["per"], body["from"], body["to"]) == ("games", "game", "2026-06-14", "2026-06-15")
    points = body["points"]
    assert [p["score"] for p in points] == list(range(4, 29))  # oldest first, the three old games cut
    # The rolling mean still counts the games before the cut: (1 + 2 + 3 + 4) / 4.
    assert points[0] == {"at": "2026-06-14T21:04:00", "score": 4, "rolling_avg": 2.5}
    assert points[-1] == {"at": "2026-06-14T21:28:00", "score": 28, "rolling_avg": 25.0}  # mean of 22..28


async def test_games_series_reaches_back_past_a_quiet_week(client, make_user, clock):
    alice = await make_user("alice", timezone="UTC")
    await add_game(alice, 10, utc(2026, 3, 1, 12))
    await add_game(alice, 30, utc(2026, 6, 15, 9))
    body = (await client.get("/api/users/alice/series", params={"range": "games"}, headers=auth(alice))).json()
    assert body["from"] == "2026-03-01"
    assert body["points"] == [
        {"at": "2026-03-01T12:00:00", "score": 10, "rolling_avg": 10.0},
        {"at": "2026-06-15T09:00:00", "score": 30, "rolling_avg": 20.0},
    ]

    empty = await make_user("bob", timezone="UTC")
    body = (await client.get("/api/users/bob/series", headers=auth(empty))).json()
    assert (body["from"], body["to"], body["points"]) == ("2026-06-15", "2026-06-15", [])


async def test_activity_has_365_distinct_days_across_dst(client, make_user, clock):
    alice = await make_user("alice", timezone="America/New_York")
    clock.move_to(utc(2026, 11, 24, 18))
    # Games on both DST change days and one today.
    await add_game(alice, 10, utc(2026, 3, 8, 16))
    await add_game(alice, 10, utc(2026, 3, 8, 17))
    await add_game(alice, 10, utc(2026, 11, 1, 5, 30))
    await add_game(alice, 10, utc(2026, 11, 1, 6, 30))  # the repeated 1 AM hour
    await add_game(alice, 10, utc(2026, 11, 24, 17))

    body = (await client.get("/api/users/alice/activity", headers=auth(alice))).json()
    days = [d["date"] for d in body["days"]]
    assert len(days) == 365 and len(set(days)) == 365
    assert days[-1] == "2026-11-24" and days[0] == "2025-11-25"
    assert days == sorted(days)
    by_date = {d["date"]: d["games"] for d in body["days"]}
    assert by_date["2026-03-08"] == 2 and by_date["2026-11-01"] == 2 and by_date["2026-11-24"] == 1
    assert body["total"] == 5


def test_date_range_steps_whole_dates():
    days = stats.date_range(date(2026, 11, 24), 365)
    assert len(set(days)) == 365
    assert all(b - a == timedelta(days=1) for a, b in zip(days, days[1:], strict=False))
    assert date(2026, 3, 8) in days and date(2026, 11, 1) in days


# --- streak -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "played_days_ago, expected",
    [
        ([], 0),
        ([0], 1),
        ([1], 1),  # yesterday still counts as a live streak
        ([2], 0),  # two days ago does not
        ([0, 1, 2], 3),
        ([1, 2, 3], 3),
        ([0, 2, 3], 1),  # gap yesterday
        ([0, 1, 3, 4], 2),
    ],
)
async def test_streak(client, make_user, clock, played_days_ago, expected):
    alice = await make_user("alice", timezone="UTC")
    for days_ago in played_days_ago:
        await add_game(alice, 10, utc(2026, 6, 15, 9) - timedelta(days=days_ago))
        await add_game(alice, 10, utc(2026, 6, 15, 10) - timedelta(days=days_ago))  # two a day: still one day
    assert (await get_stats(client, alice))["streak"] == expected


async def test_streak_uses_the_owners_today_not_the_servers(client, make_user, clock):
    # 11:30 PM Eastern on Nov 24 is already 04:30 UTC on Nov 25 (and Nov 25 13:30 in Tokyo,
    # the forced process timezone). The owner's "today" is still Nov 24.
    alice = await make_user("alice", timezone="America/New_York")
    for day in (22, 23, 24):
        await add_game(alice, 10, utc(2026, 11, day, 20))  # 3 PM Eastern each day
    clock.move_to(utc(2026, 11, 25, 4, 30))
    await add_game(alice, 10, utc(2026, 11, 25, 4, 29))  # 11:29 PM Eastern, Nov 24
    assert (await get_stats(client, alice))["streak"] == 3

    # A Tokyo player with games on the same UTC instants has different days.
    kenji = await make_user("kenji", timezone="Asia/Tokyo")
    for day in (22, 23, 24):
        await add_game(kenji, 10, utc(2026, 11, day, 20))  # 5 AM the next day in Tokyo: Nov 23, 24, 25
    assert (await get_stats(client, kenji))["streak"] == 3


async def test_changing_timezone_does_not_change_a_past_streak(client, make_user, clock):
    alice = await make_user("alice", timezone="America/New_York")
    clock.move_to(utc(2026, 11, 24, 23))  # 6 PM Eastern, Nov 24
    for day in (22, 23, 24):
        await add_game(alice, 10, utc(2026, 11, day, 22))
    assert (await get_stats(client, alice))["streak"] == 3
    activity_before = (await client.get("/api/users/alice/activity", headers=auth(alice))).json()

    r = await client.patch("/api/me", json={"timezone": "Europe/London"}, headers=auth(alice))
    assert r.status_code == 200
    assert (await get_stats(client, alice))["streak"] == 3
    activity_after = (await client.get("/api/users/alice/activity", headers=auth(alice))).json()
    played = lambda body: [d for d in body["days"] if d["games"]]  # noqa: E731
    assert played(activity_after) == played(activity_before)


# --- visibility ----------------------------------------------------------------------------------


async def test_everyone_sees_a_profile_and_guests_do_not_get_the_full_name(client, make_user, clock):
    alice, bob = (
        await make_user("alice", display_name="Alice A", avatar_url="https://img.example/a.png"),
        await make_user("bob"),
    )
    await add_game(alice, 42, utc(2026, 6, 14, 12))

    # Bob has no connection to alice at all, and the guest is not even signed in.
    for headers, name in ((auth(bob), "Alice A"), ({}, None)):
        seen = (await client.get("/api/users/alice/stats", headers=headers)).json()
        assert seen["user"] == {"username": "alice", "display_name": name, "avatar_url": "https://img.example/a.png"}
        assert seen["is_self"] is False and seen["pb"] == 42 and seen["games"] == 1 and "visible" not in seen
        for path in ("series", "activity"):
            assert (await client.get(f"/api/users/alice/{path}", headers=headers)).status_code == 200
    assert (await client.get("/api/users/nobody/stats")).status_code == 404


async def get_score_range(client, user):
    r = await client.get(f"/api/users/{user.username}/score-range")
    assert r.status_code == 200, r.text
    return r.json()


async def test_score_range_needs_ten_ranked_games(client, make_user, clock):
    alice = await make_user("alice")
    for i in range(9):
        await add_game(alice, 40 + i, utc(2026, 6, 1, 15) + timedelta(hours=i))
    await add_game(alice, 99, utc(2026, 6, 2, 15), settings=CUSTOM)  # a custom game is not one of them

    body = await get_score_range(client, alice)
    assert (body["games"], body["needed"], body["record"]) == (9, 10, 48)
    assert body["centre"] is None and body["record_chance"] is None and body["scores"] == []

    await add_game(alice, 44, utc(2026, 6, 3, 15))
    body = await get_score_range(client, alice)
    assert body["games"] == 10 and body["centre"] is not None


async def test_score_range_uses_the_last_40_ranked_games(client, make_user, clock):
    alice = await make_user("alice")
    # Five old games around 20, then forty around 45: the old ones are out of the window.
    scores = [20] * 5 + [44, 45, 46, 45] * 10
    for i, score in enumerate(scores):
        await add_game(alice, score, utc(2026, 5, 1, 15) + timedelta(hours=i))

    body = await get_score_range(client, alice)
    assert (body["games"], body["window"], body["excluded"]) == (40, 40, 0)
    assert 44.5 < body["centre"] < 45.5
    assert (body["low"], body["high"]) == (44, 46)
    assert sum(row["games"] for row in body["scores"]) == 40
    # The axis reaches the record even when the curve does not.
    assert body["record"] == 46 and body["scores"][-1]["score"] >= 46


def test_score_range_weighs_recent_games_more():
    # Newest first: twenty games of 50, then twenty of 40. The plain mean is 45.
    body = score_range.score_range([50] * 20 + [40] * 20, 50)
    assert 45.5 < body["centre"] < 47
    # Twenty games back counts half: the shares of the two bars are two to one.
    by_score = {row["score"]: row for row in body["scores"]}
    assert by_score[50]["share"] == pytest.approx(2 * by_score[40]["share"], abs=0.001)
    assert by_score[50]["share"] + by_score[40]["share"] == pytest.approx(1, abs=0.001)


def test_score_range_sets_unusual_games_aside_on_both_sides():
    steady = [44, 45, 46, 45, 47, 43, 45, 46, 44, 45] * 3
    plain = score_range.score_range(steady, 47)
    # One game walked away from and one far above the rest.
    body = score_range.score_range([5, *steady[:14], 70, *steady[14:]], 70)

    assert plain["excluded"] == 0 and body["excluded"] == 2
    assert body["centre"] == pytest.approx(plain["centre"], abs=0.3)
    assert body["spread"] == pytest.approx(plain["spread"], abs=0.3)
    by_score = {row["score"]: row for row in body["scores"]}
    assert (by_score[5]["excluded"], by_score[5]["games"]) == (1, 0)
    assert (by_score[70]["excluded"], by_score[70]["games"]) == (1, 0)
    assert by_score[5]["excluded_share"] > 0 and by_score[5]["share"] == 0
    # They stay on the axis, and the record so far out is next to impossible to beat.
    assert body["scores"][0]["score"] == 5 and body["scores"][-1]["score"] == 70
    assert body["record_chance"] == 0


def test_score_range_keeps_every_game_of_an_erratic_player():
    body = score_range.score_range([30, 50, 35, 48, 31, 44, 52, 38, 41, 29, 47, 33], 52)
    assert body["excluded"] == 0 and body["spread"] > 6


def test_score_range_does_not_set_aside_a_steady_players_good_game():
    # The median distance is 0 here; without its floor, 46 would be an outlier.
    body = score_range.score_range([46] + [40] * 14, 46)
    assert body["excluded"] == 0


def test_score_range_chances_add_up():
    body = score_range.score_range([44, 45, 46, 45, 47, 43, 45, 46, 44, 45, 48, 42], 48)
    rows = body["scores"]
    assert sum(row["exact"] for row in rows) == pytest.approx(1, abs=0.002)
    assert rows[0]["at_least"] == pytest.approx(1, abs=0.001)
    middle = next(row for row in rows if row["score"] == 45)
    assert middle["at_least"] == pytest.approx(sum(row["exact"] for row in rows if row["score"] >= 45), abs=0.002)
    assert all(a["at_least"] >= b["at_least"] for a, b in zip(rows, rows[1:], strict=False))
    assert 0 < body["record_chance"] < 0.25


def test_score_range_of_identical_scores_still_has_a_width():
    body = score_range.score_range([40] * 12, 40)
    assert (body["centre"], body["spread"]) == (40, 1)
    assert (body["low"], body["high"]) == (39, 41)
