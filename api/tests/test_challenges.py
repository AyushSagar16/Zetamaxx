from datetime import timedelta

from sqlalchemy import func, select, update

from app.db import SessionLocal
from app.game.settings import STANDARD
from app.models import Challenge, Game
from app.routers import challenges
from tests.conftest import auth

SHORT = {**STANDARD, "duration": 30}


def headers(user):
    return auth(user) if user else {}


async def create(client, user, settings=SHORT) -> str:
    r = await client.post("/api/challenges", json={"settings": settings}, headers=auth(user))
    assert r.status_code == 200, r.text
    return r.json()["code"]


async def accept(client, code, user=None):
    return await client.post(f"/api/challenges/{code}/accept", headers=headers(user))


async def begin(client, code, user):
    return await client.post(f"/api/challenges/{code}/start", headers=headers(user))


async def sync(client, code, user=None, **body) -> dict:
    r = await client.post(f"/api/challenges/{code}/sync", json=body, headers=headers(user))
    assert r.status_code == 200, r.text
    return r.json()


async def test_a_guest_plays_the_host_from_link_to_result(client, make_user, clock):
    ada = await make_user("ada", display_name="Ada L")
    code = await create(client, ada)

    # The link shows the challenge to anyone, without the host's full name when signed out.
    seen = (await client.get(f"/api/challenges/{code}")).json()
    assert (seen["phase"], seen["role"], seen["guest"], seen["settings"]) == ("open", None, None, SHORT)
    assert seen["host"]["user"]["username"] == "ada" and seen["host"]["user"]["display_name"] is None

    accepted = (await accept(client, code)).json()
    token = accepted["token"]
    assert (accepted["phase"], accepted["role"], accepted["guest"]["user"]) == ("ready", "guest", None)
    assert (await sync(client, code, ada))["guest"]["here"] is True

    started = (await begin(client, code, ada)).json()
    assert started["starts_in_ms"] == 4000 and started["seed"] is not None
    assert (await sync(client, code, token=token))["seed"] == started["seed"]
    assert (await sync(client, code))["seed"] is None  # an onlooker is not told

    clock.shift(timedelta(seconds=14))
    await sync(client, code, ada, score=5)
    mid = await sync(client, code, token=token, score=7)
    assert (mid["host"]["score"], mid["guest"]["score"], mid["phase"]) == (5, 7, "playing")

    clock.shift(timedelta(seconds=20))
    await sync(client, code, ada, score=11, done=True)
    over = await sync(client, code, token=token, score=12, done=True)
    assert (over["phase"], over["host"]["score"], over["guest"]["score"]) == ("finished", 11, 12)

    async with SessionLocal() as session:
        assert (await session.execute(select(func.count()).select_from(Game))).scalar() == 0


async def test_making_and_starting_need_the_right_player(client, make_user):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)
    assert (await begin(client, code, ada)).json()["error"]["code"] == "no_opponent"
    assert (await accept(client, code, ada)).json()["error"]["code"] == "own_challenge"
    assert (await accept(client, code, alan)).status_code == 200
    assert (await begin(client, code, alan)).status_code == 403
    assert (await begin(client, code, None)).status_code == 403


async def test_only_one_player_can_accept(client, make_user):
    ada, alan, emmy = [await make_user(name) for name in ("ada", "alan", "emmy")]
    code = await create(client, ada)
    first = (await accept(client, code, alan)).json()
    # Accepting again (another device) is the same seat; anyone else is too late.
    assert (await accept(client, code, alan)).json()["token"] == first["token"]
    assert (await accept(client, code, emmy)).json()["error"]["code"] == "challenge_taken"
    assert (await accept(client, code)).json()["error"]["code"] == "challenge_taken"
    assert (await sync(client, code, emmy, token="wrong", score=9))["role"] is None
    assert (await sync(client, code, token="ключ"))["role"] is None  # a token need not be ASCII to be wrong


async def test_starting_twice_keeps_the_first_start(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    await accept(client, code)
    first = (await begin(client, code, ada)).json()
    clock.shift(timedelta(seconds=1))
    second = (await begin(client, code, ada)).json()
    assert second["seed"] == first["seed"] and second["starts_in_ms"] == 3000


async def test_scores_count_only_during_the_game_and_never_fall(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    token = (await accept(client, code)).json()["token"]
    assert (await sync(client, code, ada, score=9))["host"]["score"] == 0  # not started
    await begin(client, code, ada)
    assert (await sync(client, code, ada, score=9))["host"]["score"] == 0  # still counting down
    clock.shift(timedelta(seconds=5))
    assert (await sync(client, code, ada, score=3))["host"]["score"] == 3
    assert (await sync(client, code, ada, score=0))["host"]["score"] == 3  # reloaded
    clock.shift(timedelta(seconds=29))
    await sync(client, code, ada, score=4, done=True)
    # Still within the last seconds: another tab of theirs may have been done first, with less.
    assert (await sync(client, code, ada, score=5, done=True))["host"]["score"] == 5
    # The other player never came back: the result stands after a few seconds.
    assert (await sync(client, code, ada))["phase"] == "playing"
    clock.shift(timedelta(seconds=6))
    final = await sync(client, code, token=token, score=40, done=True)
    assert (final["phase"], final["guest"]["score"]) == ("finished", 0)
    assert (await sync(client, code, ada, score=50))["host"]["score"] == 5


async def test_a_player_who_stops_calling_is_away(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    await accept(client, code)
    assert (await sync(client, code, ada))["guest"]["here"] is True
    clock.shift(timedelta(seconds=11))
    state = await sync(client, code, ada)
    assert (state["guest"]["here"], state["host"]["here"]) == (False, True)


async def test_challenges_expire_and_are_removed(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    clock.shift(timedelta(hours=25))
    assert (await client.get(f"/api/challenges/{code}")).status_code == 404
    assert (await accept(client, code)).status_code == 404
    await create(client, ada)
    async with SessionLocal() as session:
        assert (await session.execute(select(func.count()).select_from(Challenge))).scalar() == 1


async def test_settings_are_checked(client, make_user):
    ada = await make_user("ada")
    bad = {**SHORT, "ops": dict.fromkeys(("add", "sub", "mul", "div"), False)}
    assert (await client.post("/api/challenges", json={"settings": bad}, headers=auth(ada))).status_code == 422


async def play_round(client, clock, code, host, token, round=1):
    clock.shift(timedelta(seconds=35))
    await sync(client, code, host, score=5, done=True, round=round)
    return await sync(client, code, token=token, score=6, done=True, round=round)


async def ask(client, code, user=None, token=None):
    return await client.post(f"/api/challenges/{code}/rematch", json={"token": token}, headers=headers(user))


async def test_a_rematch_starts_once_both_ask(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    token = (await accept(client, code)).json()["token"]
    first = (await begin(client, code, ada)).json()
    assert (await ask(client, code, ada)).json()["host"]["rematch"] is False  # not over yet
    assert (await play_round(client, clock, code, ada, token))["phase"] == "finished"

    assert (await ask(client, code)).status_code == 403  # an onlooker
    assert (await ask(client, code, token=token)).json()["phase"] == "finished"
    assert (await sync(client, code, ada))["guest"]["rematch"] is True

    again = (await ask(client, code, ada)).json()
    assert (again["phase"], again["round"], again["starts_in_ms"]) == ("playing", 2, 4000)
    assert again["settings"] == SHORT and again["seed"] != first["seed"]
    assert (again["host"]["score"], again["guest"]["score"], again["guest"]["rematch"]) == (0, 0, False)

    # A call left over from the first game does not count in the second.
    clock.shift(timedelta(seconds=5))
    late = await sync(client, code, ada, score=5, done=True, round=1)
    assert (late["host"]["score"], late["phase"]) == (0, "playing")
    assert (await play_round(client, clock, code, ada, token, round=2))["phase"] == "finished"


async def test_a_rematch_does_not_start_without_someone_who_left(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    token = (await accept(client, code)).json()["token"]
    await begin(client, code, ada)
    await play_round(client, clock, code, ada, token)
    await ask(client, code, token=token)
    clock.shift(timedelta(seconds=11))
    waiting = (await ask(client, code, ada)).json()
    assert (waiting["phase"], waiting["host"]["rematch"], waiting["guest"]["rematch"]) == ("finished", True, False)
    # Back on the page, they can ask again; by then the host has been calling all along.
    await sync(client, code, ada)
    assert (await ask(client, code, token=token)).json()["round"] == 2


async def test_settings_can_change_until_someone_accepts(client, make_user):
    ada, alan = await make_user("ada"), await make_user("alan")
    code = await create(client, ada)

    async def change(settings, user):
        return await client.patch(f"/api/challenges/{code}", json={"settings": settings}, headers=headers(user))

    assert (await change(STANDARD, alan)).status_code == 403
    assert (await change(STANDARD, None)).status_code == 403
    changed = (await change(STANDARD, ada)).json()
    assert (changed["code"], changed["settings"], changed["phase"]) == (code, STANDARD, "open")

    # Someone still looking at the old settings is shown the new ones before they are in.
    url = f"/api/challenges/{code}/accept"
    stale = await client.post(url, json={"settings": SHORT}, headers=auth(alan))
    assert stale.json()["error"]["code"] == "settings_changed"
    assert (await client.post(url, json={"settings": STANDARD}, headers=auth(alan))).status_code == 200

    assert (await change(SHORT, ada)).json()["error"]["code"] == "already_accepted"
    assert (await sync(client, code, ada))["settings"] == STANDARD


async def test_a_host_needs_no_account(client, make_user, clock):
    ada = await make_user("ada")
    made = (await client.post("/api/challenges", json={"settings": SHORT})).json()
    code, host = made["code"], made["token"]
    assert (made["role"], made["host"]["user"]) == ("host", None) and host
    url = f"/api/challenges/{code}"

    # The token is what makes them the host; nobody else is, and it is not told to anyone.
    assert (await client.patch(url, json={"settings": STANDARD})).status_code == 403
    assert (await client.patch(url, json={"settings": STANDARD, "token": host})).json()["settings"] == STANDARD
    assert (await client.patch(url, json={"settings": SHORT, "token": host})).status_code == 200
    own = await client.post(f"{url}/accept", json={"token": host})
    assert own.json()["error"]["code"] == "own_challenge"
    assert host not in (await client.get(url)).text

    accepted = (await accept(client, code, ada)).json()
    assert accepted["role"] == "guest" and accepted["token"] != host
    for wrong in ({}, {"token": accepted["token"]}):
        assert (await client.post(f"{url}/start", json=wrong)).status_code == 403
    assert (await client.post(f"{url}/start", json={"token": host})).json()["phase"] == "playing"

    clock.shift(timedelta(seconds=35))
    await sync(client, code, token=host, score=5, done=True)
    over = await sync(client, code, ada, score=6, done=True)
    assert (over["phase"], over["host"]["score"], over["guest"]["score"]) == ("finished", 5, 6)
    await ask(client, code, token=host)
    assert (await ask(client, code, ada)).json()["round"] == 2


async def test_a_host_with_an_account_gets_no_token(client, make_user):
    ada = await make_user("ada")
    r = await client.post("/api/challenges", json={"settings": SHORT}, headers=auth(ada))
    assert r.json()["token"] is None


async def test_accepting_again_with_the_same_token_is_the_same_player(client, make_user, clock):
    ada = await make_user("ada")
    code = await create(client, ada)
    url, token = f"/api/challenges/{code}/accept", "t" * 43
    clock.shift(timedelta(hours=23, minutes=59))
    for _ in range(2):  # the first answer may have been lost on the way
        r = await client.post(url, json={"token": token})
        assert (r.status_code, r.json()["token"]) == (200, token)
    assert (await client.post(url, json={"token": "u" * 43})).json()["error"]["code"] == "challenge_taken"
    clock.shift(timedelta(minutes=5))  # accepting late leaves time to start
    assert (await begin(client, code, ada)).status_code == 200


async def test_a_short_token_is_replaced(client, make_user):
    code = await create(client, await make_user("ada"))
    r = await client.post(f"/api/challenges/{code}/accept", json={"token": "guess"})
    assert len(r.json()["token"]) == 43


async def test_a_players_token_is_not_for_another_account(client, make_user):
    ada, alan, emmy = [await make_user(name) for name in ("ada", "alan", "emmy")]
    code = await create(client, ada)
    token = (await accept(client, code, alan)).json()["token"]
    assert (await sync(client, code, emmy, token=token))["role"] is None
    assert (await sync(client, code, token=token))["role"] == "guest"  # alan, whose session has lapsed


async def test_settings_changed_while_accepting(client, make_user, monkeypatch):
    """The change comes after the settings were compared and before the seat is taken."""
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
    r = await client.post(f"/api/challenges/{code}/accept", json={"settings": SHORT})
    assert r.json()["error"]["code"] == "settings_changed"
    monkeypatch.undo()
    assert (await sync(client, code))["phase"] == "open"
