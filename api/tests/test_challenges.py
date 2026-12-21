from datetime import timedelta

from sqlalchemy import func, select, update

from app.db import SessionLocal
from app.game.settings import STANDARD
from app.models import Challenge, ChallengePlayer, Game
from app.routers import challenges
from tests.conftest import auth

SHORT = {**STANDARD, "duration": 30}


def headers(user):
    return auth(user) if user else {}


async def create(client, user, settings=SHORT) -> str:
    r = await client.post("/api/challenges", json={"settings": settings}, headers=auth(user))
    assert r.status_code == 200, r.text
    return r.json()["code"]


async def join(client, code, user=None, **body):
    return await client.post(f"/api/challenges/{code}/join", json=body, headers=headers(user))


async def begin(client, code, user=None, **body):
    return await client.post(f"/api/challenges/{code}/start", json=body, headers=headers(user))


async def sync(client, code, user=None, **body) -> dict:
    r = await client.post(f"/api/challenges/{code}/sync", json=body, headers=headers(user))
    assert r.status_code == 200, r.text
    return r.json()


def scores(state) -> list[int]:
    """Every player's score, by seat."""
    return [player["score"] for player in state["players"]]


def mine(state) -> dict:
    return next(player for player in state["players"] if player["id"] == state["me"])


async def test_three_players_from_link_to_result(client, make_user, clock):
    ada, alan = await make_user("ada", display_name="Ada L"), await make_user("alan")
    code = await create(client, ada)

    # The link shows the challenge to anyone, without the host's full name when signed out.
    seen = (await client.get(f"/api/challenges/{code}")).json()
    assert (seen["phase"], seen["role"], seen["me"], seen["settings"]) == ("open", None, None, SHORT)
    [host] = seen["players"]
    assert (host["user"]["username"], host["user"]["display_name"], host["host"], host["seat"]) == (
        "ada",
        None,
        True,
        1,
    )
    assert seen["can_start"] is False

    joined = (await join(client, code)).json()
    token = joined["token"]
    assert (joined["phase"], joined["role"], mine(joined)["user"], mine(joined)["seat"]) == ("open", "player", None, 2)
    third = (await join(client, code, alan)).json()
    assert (mine(third)["seat"], mine(third)["user"]["username"], third["can_start"]) == (3, "alan", False)
    lobby = await sync(client, code, ada)
    assert [player["here"] for player in lobby["players"]] == [True, True, True] and lobby["can_start"] is True

    started = (await begin(client, code, ada)).json()
    assert started["starts_in_ms"] == 4000 and started["seed"] is not None
    assert all(player["playing"] for player in started["players"])
    assert (await sync(client, code, token=token))["seed"] == started["seed"]
    assert (await sync(client, code))["seed"] is None  # an onlooker is not told

    clock.shift(timedelta(seconds=14))
    await sync(client, code, ada, score=5)
    await sync(client, code, alan, score=9)
    mid = await sync(client, code, token=token, score=7)
    assert (scores(mid), mid["phase"]) == ([5, 7, 9], "playing")

    clock.shift(timedelta(seconds=20))
    await sync(client, code, ada, score=11, done=True)
    assert (await sync(client, code, alan, score=14, done=True))["phase"] == "playing"
    over = await sync(client, code, token=token, score=12, done=True)
    assert (over["phase"], scores(over)) == ("finished", [11, 12, 14])

    async with SessionLocal() as session:
        assert (await session.execute(select(func.count()).select_from(Game))).scalar() == 0


async def test_starting_needs_the_host_and_someone_to_play(client, make_user):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)
    assert (await begin(client, code, ada)).json()["error"]["code"] == "no_opponent"
    # The host is in already: joining their own game changes nothing.
    assert len((await join(client, code, ada)).json()["players"]) == 1
    assert (await join(client, code, alan)).status_code == 200
    assert (await begin(client, code, alan)).status_code == 403
    assert (await begin(client, code)).status_code == 403


async def test_joining_twice_is_the_same_player(client, make_user):
    ada, alan, emmy = [await make_user(name) for name in ("ada", "alan", "emmy")]
    code = await create(client, ada)
    first = (await join(client, code, alan)).json()
    # Joining again (another device) is the same place.
    again = (await join(client, code, alan)).json()
    assert (again["token"], again["me"], len(again["players"])) == (first["token"], first["me"], 2)
    assert (await sync(client, code, emmy, token="wrong", score=9))["role"] is None
    assert (await sync(client, code, token="ключ"))["role"] is None  # a token need not be ASCII to be wrong


async def test_a_game_holds_only_so_many(client, make_user, monkeypatch):
    monkeypatch.setattr(challenges, "MAX_PLAYERS", 3)
    code = await create(client, await make_user("ada"))
    for _ in range(2):
        assert (await join(client, code)).status_code == 200
    state = await sync(client, code)
    assert (state["full"], len(state["players"])) == (True, 3)
    assert (await join(client, code)).json()["error"]["code"] == "challenge_full"
    assert len((await sync(client, code))["players"]) == 3


async def test_starting_twice_keeps_the_first_start(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    await join(client, code)
    first = (await begin(client, code, ada)).json()
    clock.shift(timedelta(seconds=1))
    second = (await begin(client, code, ada)).json()
    assert (second["seed"], second["starts_in_ms"], second["round"]) == (first["seed"], 3000, 1)


async def test_scores_count_only_during_the_game_and_never_fall(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    token = (await join(client, code)).json()["token"]
    assert scores(await sync(client, code, ada, score=9))[0] == 0  # not started
    await begin(client, code, ada)
    assert scores(await sync(client, code, ada, score=9))[0] == 0  # still counting down
    clock.shift(timedelta(seconds=5))
    assert scores(await sync(client, code, ada, score=3))[0] == 3
    assert scores(await sync(client, code, ada, score=0))[0] == 3  # reloaded
    clock.shift(timedelta(seconds=29))
    await sync(client, code, ada, score=4, done=True)
    # Still within the last seconds: another tab of theirs may have been done first, with less.
    assert scores(await sync(client, code, ada, score=5, done=True))[0] == 5
    # The other player never came back: the result stands after a few seconds.
    assert (await sync(client, code, ada))["phase"] == "playing"
    clock.shift(timedelta(seconds=6))
    final = await sync(client, code, token=token, score=40, done=True)
    assert (final["phase"], scores(final)) == ("finished", [5, 0])
    assert scores(await sync(client, code, ada, score=50))[0] == 5


async def test_a_player_who_stops_calling_is_away(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    await join(client, code)
    assert (await sync(client, code, ada))["players"][1]["here"] is True
    clock.shift(timedelta(seconds=11))
    state = await sync(client, code, ada)
    assert [player["here"] for player in state["players"]] == [True, False]


async def test_challenges_expire_and_are_removed(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    await join(client, code)
    clock.shift(timedelta(hours=25))
    assert (await client.get(f"/api/challenges/{code}")).status_code == 404
    assert (await join(client, code)).status_code == 404
    await create(client, ada)
    async with SessionLocal() as session:
        assert (await session.execute(select(func.count()).select_from(Challenge))).scalar() == 1
        assert (await session.execute(select(func.count()).select_from(ChallengePlayer))).scalar() == 1


async def test_settings_are_checked(client, make_user):
    ada = await make_user("ada")
    bad = {**SHORT, "ops": dict.fromkeys(("add", "sub", "mul", "div"), False)}
    assert (await client.post("/api/challenges", json={"settings": bad}, headers=auth(ada))).status_code == 422


async def play_round(client, clock, code, host, token, round=1):
    clock.shift(timedelta(seconds=35))
    await sync(client, code, host, score=5, done=True, round=round)
    return await sync(client, code, token=token, score=6, done=True, round=round)


async def test_the_host_starts_the_next_round(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    token = (await join(client, code)).json()["token"]
    first = (await begin(client, code, ada)).json()
    assert first["can_start"] is False  # not over yet
    over = await play_round(client, clock, code, ada, token)
    assert (over["phase"], over["can_start"]) == ("finished", False)  # the host is here: it is theirs to start
    assert (await begin(client, code, token=token)).status_code == 403
    assert (await begin(client, code)).status_code == 403  # an onlooker

    again = (await begin(client, code, ada)).json()
    assert (again["phase"], again["round"], again["starts_in_ms"]) == ("playing", 2, 4000)
    assert again["settings"] == SHORT and again["seed"] != first["seed"]
    assert scores(again) == [0, 0] and all(player["playing"] for player in again["players"])

    # A call left over from the first game does not count in the second.
    clock.shift(timedelta(seconds=5))
    late = await sync(client, code, ada, score=5, done=True, round=1)
    assert (scores(late), late["phase"]) == ([0, 0], "playing")
    assert (await play_round(client, clock, code, ada, token, round=2))["phase"] == "finished"


async def test_someone_who_left_sits_the_next_round_out(client, make_user, clock):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)
    token = (await join(client, code)).json()["token"]
    await join(client, code, alan)
    await begin(client, code, ada)
    await play_round(client, clock, code, ada, token)
    clock.shift(timedelta(seconds=11))  # alan never came back
    await sync(client, code, ada)
    await sync(client, code, token=token)
    again = (await begin(client, code, ada)).json()
    assert [player["playing"] for player in again["players"]] == [True, True, False]
    # Back during the game, they watch it: nothing they send counts, and it does not wait for them.
    clock.shift(timedelta(seconds=5))
    back = await sync(client, code, alan, score=9, round=2)
    assert (scores(back), back["seed"] is not None) == ([0, 0, 0], True)
    assert (await play_round(client, clock, code, ada, token, round=2))["phase"] == "finished"
    # And they are in the one after.
    await sync(client, code, alan)
    assert all(player["playing"] for player in (await begin(client, code, ada)).json()["players"])


async def test_joining_during_a_game_waits_for_the_next(client, make_user, clock):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)
    token = (await join(client, code)).json()["token"]
    await begin(client, code, ada)
    clock.shift(timedelta(seconds=10))
    late = (await join(client, code, alan)).json()
    assert (late["phase"], mine(late)["playing"], late["role"]) == ("playing", False, "player")
    assert scores(await sync(client, code, alan, score=8))[2] == 0
    assert (await play_round(client, clock, code, ada, token))["phase"] == "finished"
    await sync(client, code, alan)
    assert all(player["playing"] for player in (await begin(client, code, ada)).json()["players"])


async def test_anyone_can_start_once_the_host_has_left(client, make_user, clock):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)
    await join(client, code, alan)
    # Never the first game: a host who is away then is sending the link to someone.
    clock.shift(timedelta(seconds=11))
    assert (await sync(client, code, alan))["can_start"] is False
    assert (await begin(client, code, alan)).status_code == 403
    await sync(client, code, ada)
    await begin(client, code, ada)
    clock.shift(timedelta(seconds=35))
    await sync(client, code, ada, score=5, done=True)
    over = await sync(client, code, alan, score=6, done=True)
    assert (over["phase"], over["can_start"]) == ("finished", False)
    assert (await begin(client, code, alan)).status_code == 403
    clock.shift(timedelta(seconds=11))
    assert (await sync(client, code, alan))["can_start"] is True
    started = (await begin(client, code, alan)).json()
    assert (started["round"], [player["playing"] for player in started["players"]]) == (2, [False, True])


async def test_joining_twice_at_once_with_and_without_an_account(client, make_user):
    """One browser's token, sent signed out and signed in at the same moment: one of them has the
    place under it, and the other is answered all the same."""
    import asyncio

    alan = await make_user("alan")
    code = await create(client, await make_user("ada"))
    token = "t" * 43
    both = await asyncio.gather(join(client, code, token=token), join(client, code, alan, token=token))
    assert [r.status_code for r in both] == [200, 200], [r.text for r in both]
    assert len((await sync(client, code))["players"]) in (2, 3)


async def test_an_older_release_can_still_delete_an_expired_challenge(client, make_user, clock):
    """After a deploy that is rolled back, the release before this one deletes expired challenges
    without knowing of their players."""
    from sqlalchemy import delete

    code = await create(client, await make_user("ada"))
    await join(client, code)
    async with SessionLocal() as session:
        await session.execute(delete(Challenge).where(Challenge.code == code))
        await session.commit()
        assert (await session.execute(select(func.count()).select_from(ChallengePlayer))).scalar() == 0


async def test_settings_can_change_until_someone_joins(client, make_user):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)

    async def change(settings, user):
        return await client.patch(f"/api/challenges/{code}", json={"settings": settings}, headers=headers(user))

    assert (await change(STANDARD, alan)).status_code == 403
    assert (await change(STANDARD, None)).status_code == 403
    changed = (await change(STANDARD, ada)).json()
    assert (changed["code"], changed["settings"], changed["phase"]) == (code, STANDARD, "open")

    # Someone still looking at the old settings is shown the new ones before they are in.
    assert (await join(client, code, alan, settings=SHORT)).json()["error"]["code"] == "settings_changed"
    assert (await join(client, code, alan, settings=STANDARD)).status_code == 200

    assert (await change(SHORT, ada)).json()["error"]["code"] == "already_joined"
    assert (await sync(client, code, ada))["settings"] == STANDARD


async def test_a_host_needs_no_account(client, make_user, clock):
    ada = await make_user("ada")
    made = (await client.post("/api/challenges", json={"settings": SHORT})).json()
    code, host = made["code"], made["token"]
    assert (made["role"], mine(made)["user"]) == ("host", None) and host
    url = f"/api/challenges/{code}"

    # The token is what makes them the host; nobody else is, and it is not told to anyone.
    assert (await client.patch(url, json={"settings": STANDARD})).status_code == 403
    assert (await client.patch(url, json={"settings": STANDARD, "token": host})).json()["settings"] == STANDARD
    assert (await client.patch(url, json={"settings": SHORT, "token": host})).status_code == 200
    assert (await join(client, code, token=host)).json()["role"] == "host"
    assert host not in (await client.get(url)).text

    joined = (await join(client, code, ada)).json()
    assert joined["role"] == "player" and joined["token"] != host
    for wrong in ({}, {"token": joined["token"]}):
        assert (await client.post(f"{url}/start", json=wrong)).status_code == 403
    assert (await begin(client, code, token=host)).json()["phase"] == "playing"

    clock.shift(timedelta(seconds=35))
    await sync(client, code, token=host, score=5, done=True)
    over = await sync(client, code, ada, score=6, done=True)
    assert (over["phase"], scores(over)) == ("finished", [5, 6])
    assert (await begin(client, code, token=host)).json()["round"] == 2


async def test_a_host_with_an_account_gets_no_token(client, make_user):
    ada = await make_user("ada")
    r = await client.post("/api/challenges", json={"settings": SHORT}, headers=auth(ada))
    assert r.json()["token"] is None


async def test_joining_again_with_the_same_token_is_the_same_player(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    token = "t" * 43
    clock.shift(timedelta(hours=23, minutes=59))
    for _ in range(2):  # the first answer may have been lost on the way
        r = await join(client, code, token=token)
        assert (r.status_code, r.json()["token"], len(r.json()["players"])) == (200, token, 2)
    assert (await join(client, code, token="u" * 43)).json()["token"] == "u" * 43
    clock.shift(timedelta(minutes=5))  # joining late leaves time to start
    assert (await begin(client, code, ada)).status_code == 200


async def test_a_short_token_is_replaced(client, make_user):
    code = await create(client, await make_user("ada"))
    assert len((await join(client, code, token="guess")).json()["token"]) == 43


async def test_a_players_token_is_not_for_another_account(client, make_user):
    ada, alan, emmy = [await make_user(name) for name in ("ada", "alan", "emmy")]
    code = await create(client, ada)
    token = (await join(client, code, alan)).json()["token"]
    assert (await sync(client, code, emmy, token=token))["role"] is None
    assert (await sync(client, code, token=token))["role"] == "player"  # alan, whose session has lapsed
    # Another account on alan's browser joins as itself, under a token of its own.
    other = (await join(client, code, emmy, token=token)).json()
    assert (mine(other)["user"]["username"], other["token"] != token, len(other["players"])) == ("emmy", True, 3)


async def test_settings_changed_while_joining(client, make_user, monkeypatch):
    """The change comes after the settings were compared and before the place is taken."""
    code = await create(client, await make_user("ada"))
    real, loads = challenges._load, 0

    async def load(session, code):
        nonlocal loads
        loads += 1
        challenge = await real(session, code)
        if loads == 1:
            async with SessionLocal() as other:
                await other.execute(update(Challenge).values(settings=STANDARD))
                await other.commit()
            await session.rollback()
            challenge = await real(session, code)
            session.expunge(challenge)
            challenge.settings = SHORT  # what had been read
        return challenge

    monkeypatch.setattr(challenges, "_load", load)
    assert (await join(client, code, settings=SHORT)).json()["error"]["code"] == "settings_changed"
    monkeypatch.undo()
    state = await sync(client, code)
    assert (state["phase"], len(state["players"])) == ("open", 1)
