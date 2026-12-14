"""Groups: creating, invites, equal permissions, the leaderboard's figures, the streak, the
chart's series, and the feed."""

import asyncio
from datetime import timedelta

from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Game, Group, GroupMember
from app.routers.groups import MAX_MEMBERS
from tests.conftest import auth
from tests.helpers import add_game, utc

NOW = utc(2026, 6, 15, 16)  # the frozen clock: Monday noon in New York
CUSTOM = {
    "duration": 30,
    "ops": {"add": True, "sub": False, "mul": False, "div": False},
    "add": {"a": [1, 9], "b": [1, 9]},
    "mul": {"a": [2, 12], "b": [2, 100]},
}


async def create_group(client, owner, name="Mathletes") -> dict:
    r = await client.post("/api/groups", json={"name": name}, headers=auth(owner))
    assert r.status_code == 200, r.text
    return r.json()


async def join(client, group: dict, user):
    r = await client.post(f"/api/invites/{group['invite_code']}/join", headers=auth(user))
    assert r.status_code == 200, r.text


async def detail(client, group: dict, viewer) -> dict:
    r = await client.get(f"/api/groups/{group['id']}", headers=auth(viewer))
    assert r.status_code == 200, r.text
    return r.json()


def names(group: dict) -> list[str]:
    return [m["user"]["username"] for m in group["members"]]


# --- creating, invites and members ----------------------------------------------------------------


async def test_create_list_and_rename_groups(client, make_user, clock):
    alice, bob = await make_user("alice"), await make_user("bob")
    group = await create_group(client, alice, "  mathletes  ")
    assert group["name"] == "mathletes" and len(group["invite_code"]) == 10
    assert names(group) == ["alice"] and group["streak"] == 0
    await create_group(client, alice, "Abacus")

    mine = (await client.get("/api/groups", headers=auth(alice))).json()["groups"]
    assert [(g["name"], g["member_count"]) for g in mine] == [("Abacus", 1), ("mathletes", 1)]
    assert (await client.get("/api/groups", headers=auth(bob))).json() == {"groups": []}
    assert (await client.get("/api/groups")).status_code == 401

    # Any member can rename a group; nobody else can.
    await join(client, group, bob)
    url = f"/api/groups/{group['id']}"
    assert (await client.patch(url, json={"name": " Zeta "}, headers=auth(bob))).json()["name"] == "Zeta"
    assert (await detail(client, group, alice))["name"] == "Zeta"
    assert (await client.patch(url, json={"name": " "}, headers=auth(bob))).status_code == 422
    carol = await make_user("carol")
    assert (await client.patch(url, json={"name": "Mine"}, headers=auth(carol))).status_code == 404


async def test_group_name_validation(client, make_user):
    alice = await make_user("alice")
    for bad in ("", "   ", "x" * 41):
        r = await client.post("/api/groups", json={"name": bad}, headers=auth(alice))
        assert r.status_code == 422, bad
    assert (await client.post("/api/groups", json={"name": "x" * 40}, headers=auth(alice))).status_code == 200


async def test_invite_preview_and_join(client, make_user, clock):
    alice, bob = await make_user("alice", display_name="Alice A"), await make_user("bob")
    group = await create_group(client, alice)
    code = group["invite_code"]

    # Anyone with the link can preview, signed in or not. Signed out, members go by username only.
    preview = (await client.get(f"/api/invites/{code}")).json()
    assert preview == {
        "group": {"id": group["id"], "name": "Mathletes", "member_count": 1, "streak": 0, "record": None},
        "top": [{"user": {"username": "alice", "display_name": None, "avatar_url": None}, "pb": None}],
        "already_member": False,
    }
    as_alice = (await client.get(f"/api/invites/{code}", headers=auth(alice))).json()
    assert as_alice["already_member"] is True and as_alice["top"][0]["user"]["display_name"] == "Alice A"

    # Joining needs an account.
    assert (await client.post(f"/api/invites/{code}/join")).status_code == 401
    joined = await client.post(f"/api/invites/{code}/join", headers=auth(bob))
    assert joined.json() == {"group_id": group["id"], "name": "Mathletes"}
    # Joining twice is harmless.
    await join(client, group, bob)
    assert names(await detail(client, group, bob)) == ["alice", "bob"]
    assert (await client.get("/api/invites/doesnotexist")).status_code == 404


async def test_a_full_group_takes_nobody_else(client, make_user, clock):
    alice, late = await make_user("alice"), await make_user("late")
    group = await create_group(client, alice)
    async with SessionLocal() as session:
        for i in range(MAX_MEMBERS - 1):
            member = await make_user(f"m{i}")
            session.add(GroupMember(group_id=group["id"], user_id=member.id))
        await session.commit()
    r = await client.post(f"/api/invites/{group['invite_code']}/join", headers=auth(late))
    assert r.status_code == 409 and r.json()["error"]["code"] == "group_full"
    async with SessionLocal() as session:
        members = select(func.count()).select_from(GroupMember).where(GroupMember.group_id == group["id"])
        assert (await session.execute(members)).scalar() == MAX_MEMBERS
    # Someone already in it is still told so, not that it is full.
    assert (await client.post(f"/api/invites/{group['invite_code']}/join", headers=auth(alice))).status_code == 200


async def test_non_members_cannot_see_a_group(client, make_user, clock):
    alice, mallory = await make_user("alice"), await make_user("mallory")
    group = await create_group(client, alice)
    gid = group["id"]
    for path in ("", "/series", "/feed"):
        r = await client.get(f"/api/groups/{gid}{path}", headers=auth(mallory))
        assert r.status_code == 404, path
        assert (await client.get(f"/api/groups/{gid}{path}")).status_code == 401
    assert (await client.delete(f"/api/groups/{gid}/members/alice", headers=auth(mallory))).status_code == 404


async def test_every_member_can_remove_anyone_and_the_last_one_out_ends_the_group(client, make_user, clock):
    alice, bob, carol = await make_user("alice"), await make_user("bob"), await make_user("carol")
    group = await create_group(client, alice)
    await join(client, group, bob)
    await join(client, group, carol)
    await add_game(bob, 30, NOW - timedelta(hours=1))
    base = f"/api/groups/{group['id']}/members"

    # Someone who joined can remove another member, the group's creator included.
    assert (await client.delete(f"{base}/alice", headers=auth(carol))).status_code == 204
    assert (await client.get(f"/api/groups/{group['id']}", headers=auth(alice))).status_code == 404
    assert (await client.delete(f"{base}/alice", headers=auth(carol))).status_code == 404
    assert (await client.delete(f"{base}/nobody", headers=auth(carol))).status_code == 404
    # Anyone can leave.
    assert (await client.delete(f"{base}/carol", headers=auth(carol))).status_code == 204
    assert names(await detail(client, group, bob)) == ["bob"]

    # The last member leaving deletes the group and its invite code. Games stay.
    assert (await client.delete(f"{base}/bob", headers=auth(bob))).status_code == 204
    async with SessionLocal() as session:
        assert (await session.execute(select(func.count()).select_from(Group))).scalar() == 0
        assert (await session.execute(select(func.count()).select_from(GroupMember))).scalar() == 0
        assert (await session.execute(select(func.count()).select_from(Game))).scalar() == 1
    assert (await client.get(f"/api/invites/{group['invite_code']}")).status_code == 404


async def test_invite_preview_shows_the_top_of_the_leaderboard(client, make_user, clock):
    alice = await make_user("alice")
    group = await create_group(client, alice)
    scores = {"alice": 40, "b1": 55, "b2": None, "b3": 61, "b4": 12, "b5": 40, "b6": 33}
    for name, score in scores.items():
        member = alice if name == "alice" else await make_user(name)
        if member is not alice:
            await join(client, group, member)
        if score is not None:
            await add_game(member, score, NOW)  # once in the group, so it counts for the streak
    await add_game(alice, 99, NOW, settings=CUSTOM)  # custom games are no record

    preview = (await client.get(f"/api/invites/{group['invite_code']}")).json()
    assert preview["group"] == {"id": group["id"], "name": "Mathletes", "member_count": 7, "streak": 1, "record": 61}
    assert [(m["user"]["username"], m["pb"]) for m in preview["top"]] == [
        ("b3", 61),
        ("b1", 55),
        ("alice", 40),
        ("b5", 40),
        ("b6", 33),
    ]


# --- the leaderboard's figures and the streak -----------------------------------------------------


async def test_members_come_with_their_record_and_their_week(client, make_user, clock):
    alice, bob, carol = await make_user("alice"), await make_user("bob"), await make_user("carol")
    group = await create_group(client, alice)
    await join(client, group, bob)
    await join(client, group, carol)

    # alice: her record is from forty days ago; 45 and 35 this week.
    await add_game(alice, 60, NOW - timedelta(days=40))
    await add_game(alice, 45, NOW - timedelta(days=2))
    await add_game(alice, 35, NOW - timedelta(days=1))
    # bob: one ranked game eight days ago, and a custom game this week, which counts as a game
    # played but never as a score. carol has never played.
    await add_game(bob, 50, NOW - timedelta(days=8))
    await add_game(bob, 99, NOW - timedelta(hours=5), settings=CUSTOM)

    members = {m["user"]["username"]: m for m in (await detail(client, group, carol))["members"]}
    figures = {name: (m["pb"], m["week_best"], m["week_games"]) for name, m in members.items()}
    assert figures == {"alice": (60, 45, 2), "bob": (50, None, 1), "carol": (None, None, 0)}
    assert members["bob"]["last_played_at"].startswith("2026-06-15T11:00:00")
    assert members["carol"]["last_played_at"] is None


async def test_group_streak_counts_days_anyone_played_since_joining(client, make_user, clock):
    alice, bob = await make_user("alice"), await make_user("bob")
    # Bob's games from before the group existed are no part of its streak.
    await add_game(bob, 20, NOW - timedelta(days=4))
    clock.move_to(NOW - timedelta(days=3, hours=1))
    group = await create_group(client, alice)
    await join(client, group, bob)
    clock.move_to(NOW)
    assert (await detail(client, group, alice))["streak"] == 0

    # Three days in a row, by different members, a custom game among them; nothing yet today.
    await add_game(alice, 30, NOW - timedelta(days=3))
    await add_game(bob, 31, NOW - timedelta(days=2), settings=CUSTOM)
    await add_game(alice, 32, NOW - timedelta(days=1))
    assert (await detail(client, group, bob))["streak"] == 3
    await add_game(bob, 33, NOW - timedelta(minutes=5))
    assert (await detail(client, group, bob))["streak"] == 4

    # Two days with no game end it.
    clock.shift(timedelta(days=2))
    assert (await detail(client, group, bob))["streak"] == 0


async def test_group_streak_waits_for_the_member_whose_day_ends_last(client, make_user, clock):
    """Monday 16:00 UTC is already Tuesday in Tokyo. A game on Sunday in New York is the day before
    New York's today, so the streak is alive, though it is two days before Tokyo's."""
    alice = await make_user("alice", timezone="America/New_York")
    kenji = await make_user("kenji", timezone="Asia/Tokyo")
    clock.move_to(NOW - timedelta(days=2))
    group = await create_group(client, alice)
    await join(client, group, kenji)
    clock.move_to(NOW)
    await add_game(alice, 30, NOW - timedelta(days=1))
    assert (await detail(client, group, kenji))["streak"] == 1


async def test_a_game_on_a_later_date_does_not_hide_a_day_still_to_be_played(client, make_user, clock):
    """Monday 16:00 UTC: Monday in New York, already Tuesday in Tokyo. Alice played Saturday and
    Sunday. A game by Kenji now is dated Tuesday, and must not cut the streak to that one day
    while Monday is still open; once Alice plays her Monday the four days join up."""
    alice = await make_user("alice", timezone="America/New_York")
    kenji = await make_user("kenji", timezone="Asia/Tokyo")
    clock.move_to(NOW - timedelta(days=3))
    group = await create_group(client, alice)
    await join(client, group, kenji)
    clock.move_to(NOW)
    await add_game(alice, 30, NOW - timedelta(days=2))
    await add_game(alice, 31, NOW - timedelta(days=1))
    assert (await detail(client, group, alice))["streak"] == 2
    await add_game(kenji, 40, NOW - timedelta(minutes=10))  # Tuesday in Tokyo
    assert (await detail(client, group, alice))["streak"] == 2
    await add_game(alice, 32, NOW - timedelta(minutes=5))  # Monday in New York
    assert (await detail(client, group, alice))["streak"] == 4


async def test_a_first_game_on_a_later_date_starts_the_streak(client, make_user, clock):
    alice = await make_user("alice", timezone="America/New_York")
    kenji = await make_user("kenji", timezone="Asia/Tokyo")
    clock.move_to(NOW - timedelta(hours=1))
    group = await create_group(client, alice)
    await join(client, group, kenji)
    clock.move_to(NOW)
    await add_game(kenji, 40, NOW - timedelta(minutes=10))  # Tuesday in Tokyo, Monday for the group
    assert (await detail(client, group, alice))["streak"] == 1


# --- chart series and feed ------------------------------------------------------------------------


async def test_series_gives_each_member_their_days_and_the_record_before_them(client, make_user, clock):
    alice = await make_user("alice", timezone="America/New_York")
    kenji = await make_user("kenji", timezone="Asia/Tokyo")
    group = await create_group(client, alice)
    await join(client, group, kenji)

    moment = utc(2026, 6, 14, 2)  # Jun 13, 10 PM in New York; Jun 14, 11 AM in Tokyo
    await add_game(alice, 30, moment)
    await add_game(alice, 44, moment + timedelta(minutes=5))
    await add_game(alice, 99, moment + timedelta(minutes=10), settings=CUSTOM)  # custom games never count
    await add_game(kenji, 50, moment)
    await add_game(kenji, 25, utc(2026, 5, 1, 3))  # inside 90 days, outside 30
    await add_game(kenji, 61, utc(2026, 1, 1, 3))  # before either range
    await add_game(kenji, 20, utc(2026, 1, 2, 3))

    async def series(range_: str) -> dict:
        r = await client.get(f"/api/groups/{group['id']}/series", params={"range": range_}, headers=auth(kenji))
        assert r.status_code == 200, r.text
        body = r.json()
        return {m["user"]["username"]: (m["before"], m["points"]) for m in body["members"]} | {
            "range": (body["from"], body["to"])
        }

    assert await series("90d") == {
        "alice": (None, [{"date": "2026-06-13", "best": 44}]),
        "kenji": (61, [{"date": "2026-05-01", "best": 25}, {"date": "2026-06-14", "best": 50}]),
        # Monday 16:00 UTC is already Tuesday in Tokyo.
        "range": ("2026-03-17", "2026-06-16"),
    }
    assert (await series("30d"))["kenji"] == (61, [{"date": "2026-06-14", "best": 50}])
    longer = await client.get(f"/api/groups/{group['id']}/series", params={"range": "1y"}, headers=auth(kenji))
    assert longer.status_code == 422


async def test_group_feed_is_members_ranked_games_newest_first(client, make_user, clock):
    alice, bob, outsider = await make_user("alice"), await make_user("bob"), await make_user("zed")
    group = await create_group(client, alice)
    await join(client, group, bob)
    await add_game(alice, 31, NOW - timedelta(hours=3))
    await add_game(bob, 32, NOW - timedelta(hours=2))
    await add_game(outsider, 99, NOW - timedelta(hours=1))
    await add_game(bob, 98, NOW - timedelta(minutes=30), settings=CUSTOM)  # custom games are not in the feed
    for i in range(22):
        await add_game(alice, 1, NOW - timedelta(days=2, minutes=i))

    first = (await client.get(f"/api/groups/{group['id']}/feed", headers=auth(bob))).json()
    assert [(g["user"]["username"], g["score"]) for g in first["items"][:2]] == [("bob", 32), ("alice", 31)]
    assert len(first["items"]) == 20 and first["next_cursor"]
    second = (
        await client.get(f"/api/groups/{group['id']}/feed", params={"cursor": first["next_cursor"]}, headers=auth(bob))
    ).json()
    assert len(second["items"]) == 4 and second["next_cursor"] is None
    assert all(g["user"]["username"] != "zed" for g in first["items"] + second["items"])


async def test_joining_twice_at_the_same_moment_joins_once(client, make_user, clock):
    alice, bob = await make_user("alice"), await make_user("bob")
    for round_ in range(10):
        group = await create_group(client, alice, name=f"Group {round_}")
        url = f"/api/invites/{group['invite_code']}/join"
        first, second = await asyncio.gather(client.post(url, headers=auth(bob)), client.post(url, headers=auth(bob)))
        assert (first.status_code, second.status_code) == (200, 200), (first.text, second.text)
        assert first.json() == second.json() == {"group_id": group["id"], "name": f"Group {round_}"}
        async with SessionLocal() as session:
            members = await session.execute(
                select(func.count()).select_from(GroupMember).where(GroupMember.group_id == group["id"])
            )
        assert members.scalar() == 2
