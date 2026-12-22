# Zetamaxx

Timed arithmetic drill (120 seconds, score = problems solved) with saved history, personal stats,
groups with leaderboards, and friends. `README.md` covers setup, Clerk configuration and deployment;
this file covers what to know before changing the code.

## Commands

| Command | What it does |
|---|---|
| `make dev` | API on :8000 and web on :3000 together |
| `make test` | pytest (api) and Vitest (web) |
| `make lint` | ruff check + format check, ESLint, `tsc --noEmit` |
| `make e2e` | Playwright test, about 3 minutes; starts its own servers on :3210 / :8210 |
| `make seed` / `make reset-db` | Sample data / wipe and recreate the dev database |

Single test: `cd api && uv run pytest tests/test_games.py -k name` or `cd web && npx vitest run tests/generator.test.ts`.

Run `make lint` and `make test` before calling a change done. CI runs both test suites on every
push to `main`, and a failure blocks the deploy.

## Layout

- `api/`: FastAPI on Python 3.15, managed with `uv`. SQLAlchemy 2.1 async over SQLite, Alembic.
  - `app/routers/`: `auth` (`/api/me`), `games`, `stats`, `groups`, `friends`, `challenges`, `training`, `admin`
  - `app/services/`: `validation` (game submission), `stats`, `training`, `visibility`, `localtime`, `clerk`
  - `app/game/`: `prng`, `generator`, `settings`, `fixture` (regenerates the shared fixture)
  - `app/auth.py`: Clerk JWT verification and the `optional_user` / `require_user` /
    `require_admin` dependencies
- `web/`: Next.js 16, React 19, Tailwind 4, shadcn/ui (on Base UI), TanStack Query, Recharts, Clerk.
  - `app/`: routes. `components/views/`: one client view per page. `components/charts/`: charts.
  - `lib/`: `prng`, `generator`, `engine`, `timer` (game logic), `api` (fetch wrapper), `pending`
    (queued saves and guest claims), `training` (a session's rounds and report), `dates`, `types` (API response shapes), `admin` (the admin
    table's order and totals)
  - `content/`: the legal pages' text, as markdown (see "Footer and legal pages").
  - `scripts/brand.mjs`: draws the site's link card and the icons from the mark; `lib/og.tsx` draws
    a player's, a group invite's, a Versus game's and a saved game's (see "The mark and the link cards").
- `shared/fixtures/problems.json`: the generator contract between the two apps (see below).
- `.github/workflows/deploy.yml`, `docker-compose.yml`, `scripts/{deploy,rollback,backup}.sh`:
  the deploy pipeline. The three scripts run on the server, from `/opt/zetamaxx`.
- `data/zetamaxx.db`: dev database, gitignored. `.env` at the repo root is read by both apps.

The browser only talks to the web app; `next.config.ts` rewrites `/api/*` to FastAPI, so there is
one origin and no CORS.

## Rules that must hold

**The problem generator is duplicated on purpose.** `web/lib/{prng,generator}.ts` and
`api/app/game/{prng,generator}.py` must produce identical sequences from the same seed, because the
server regenerates each game to validate it. Both test suites check `shared/fixtures/problems.json`.
If they disagree, fix that before anything else. Regenerate the fixture only when changing the
generator deliberately: `cd api && uv run python -m app.game.fixture`.

**Game validation** (`api/app/services/validation.py`):
- The server issues the seed and start time; the score is counted by the server, never taken from
  the client.
- A game is saved only if it arrives within 30 seconds of when it should have ended. There is no
  late path. Nor an early one: a game that arrives more than 2 seconds before its clock could
  have run out is rejected (`too_early`); the client's clock starts only once the start has
  arrived, so an honest game is never early. For that reason the client uses a prefetched start only if it is under 20 seconds old.
- Restarted or abandoned games leave no trace. A rejected submission deletes its start row, and
  unused starts are pruned after 31 minutes.
- A game with no answers counts as abandoned: the client does not send it and the server rejects it.
  A game left to run out untouched must not record a score of 0.
- Answers under 150 ms: more than 10% rejects the game; fewer saves it with `games.flagged = true`.
  Nothing reads that flag yet.
- Guests' games are validated and held on the `game_starts` row, then claimed after sign-in, up to
  30 minutes after the game started. Every game a guest finishes in that time is claimed, not
  only the last: the browser keeps the list (`zetamaxx.pendingClaim`, `web/lib/pending.ts`) and
  claims them in the order played, with one toast for the lot.
- No network calls during play (a Versus game is the one exception; see "Versus").

**Ranked and custom games:**
- A game is ranked exactly when its settings equal `STANDARD` (the server decides, `games.is_ranked`);
  any other settings make a custom game. There is no separate mode switch: the settings window
  (gear button in the header, guests included) says whether the chosen settings are ranked, and the
  choice is kept in `localStorage` (`web/lib/prefs.ts`). What is read back is rebuilt by
  `parseSettings` into exactly the server's shape, because the server refuses unknown keys.
- Settings hold ranges for addition and multiplication only. Subtraction and division are those
  problems in reverse and reuse their ranges.
- Profile: the record, ranked game count, recent average, improvement, progress chart and score
  range are ranked only. The streak, last played, activity heatmap and match history count every game. Sorting the
  history by score lists ranked games only. Custom games have no record: `is_pb` is always false
  for them, and the share text gives only the score and says it was a custom game.
- On the results a game ends on, a custom game is labelled just "Custom"; its length and ranges are in a tooltip
  on that word (`components/CustomLabel.tsx`: hover, or a tap on a phone). The match history
  writes them out on the game's line instead (see "Match history"), and a saved game's own page
  lists them.
- The game's top bar always says "Ranked" or "Custom" before the score ("Ranked · Score 12", so
  that word never moves as the score grows or is hidden): before, during and after a
  game. The one exception is classic mode during a game, where it is there for screen readers only.
- The score and the clock in that bar are switches (`components/HideToggle.tsx`): an eye and
  the figure, "Score N" on the left and the seconds on the right (there the eye is at the
  bar's edge, the figure against it). A press hides the figure ("Hidden", the eye struck
  through) and another shows it again; each choice is kept in `localStorage`
  (`zetamaxx.hideScore`, `zetamaxx.hideTimer`), like classic mode a matter of looks only, never
  sent to the server. Hidden stays hidden on the results too: the score is then only the large
  one in the middle of the page. Under a pointer, or with keyboard focus, the words turn over
  (150 ms, about the horizontal axis) to say what a press would do: "Hide" or "Show". Both
  sides share one cell, so nothing beside them moves. Which side shows is its opacity, switched
  as the turn passes edge-on; do not use `backface-visibility` for it, which Firefox does not
  apply to the words inside (both sides showed at once). A click leaves typing focus in the answer
  field (`preventDefault` on `mousedown`, so a phone's keyboard stays up); a press from the
  keyboard hands it back. Classic mode's screens have no such switches and always show both.
- **Classic mode** (a checkbox in the settings window, labelled "Yadu mode" there, kept in `localStorage` under its own key,
  `zetamaxx.classic`) changes only how the game screen and its end screen look: the clock and
  score in the top corners and a band across the page, holding the problem and a boxed answer
  field on one line during a game and the score afterwards. It is not part of the game's settings, is never sent to the server and never makes a
  game custom. While it is on, `Game` sets `data-classic` on `<html>`, and `globals.css` takes
  the header out of the page until the top edge is hovered, the header is focused or the account menu opened from it is up (not while the settings window is open: the page under it, header included, is out of reach); it then
  slides down from the top, over the clock and score (only where a pointer can hover; on a touch
  screen the header stays). Other pages, and the results page of a saved game, are unchanged.
  - That screen copies the owner's mockup (sizes then tuned by the owner), so the Design section
    does not apply to it: black Helvetica on white (`font-classic`), in the dark theme too
    (see "Light and dark"), "Seconds left: N"
    and "Score: N" at 17px, 16px from the edges, a `#ddd` band 72px tall whose top is 29% of the way
    down the window, the problem at 36px and a 184×48 answer field with a 2px blue edge (`--classic-band`, `--classic-ring`). Nothing
    else is on it: no mode label and no Restart button (Escape still restarts). Unlike the normal
    screen, the answer field does not take focus back: a click outside it removes focus (the blue
    edge becomes a thin grey border) and a click on it, or a new game, gives it back. Do not restyle it
    to match the rest of the app.
  - Its end screen is from a second mockup: the same top row, and in the band "Score: N" at the
    problem's size over a 14px line, "Try again or change settings.", whose two links
    (`--classic-link`) start a game and open the settings window. It deliberately shows nothing
    else: no save status, sign-up prompt, record badge, share button or list of answers. The game
    is still saved as usual, and Enter still plays again.
- Opening the settings window drops a game in progress (no trace, like a restart); closing it starts
  a new game if one was dropped, and Save always starts one (cancelling on the results keeps them).

**Time and dates:**
- Timestamps are UTC, stored through the `UTCDateTime` type, always timezone-aware. Never call
  `.astimezone()` on a naive datetime, and never use `date.today()` or the server's date.
- Each game stores the player's local date, hour and offset at the moment it finished. Per-day stats
  group by that stored `local_date`; no timezone math at read time. "Today" for a streak is today in
  the profile owner's timezone.
- A player's timezone is never chosen by hand: `TimezoneSync` (`web/components/Providers.tsx`) sends
  the browser's zone on first sign-in and again whenever it differs from the stored one. Only games
  saved afterwards use the new zone.
- Backend tests run with `TZ=Asia/Tokyo` to catch mistakes here.
- Frontend: never pass a `YYYY-MM-DD` string to `new Date()` (it shifts a day in US timezones). Use
  the day-number helpers in `web/lib/dates.ts`. A calendar widget's `Date` objects are made and
  read only with `toCalendarDate` / `fromCalendarDate` there.
- The viewer's own clock is used only on the friends page, a group's page and the admin dashboard. There, "active
  2w ago", when a request was sent and a feed's dates and times come from UTC moments
  (`finished_at` on a game, `last_played_at` on a friend or a group's member, `requested_at` on a
  request) read in the viewer's zone (`viewerLocal`, `formatAgo` in `web/lib/format.ts`). Everything about a single
  player's history still uses the stored local date and time.

**What is cached belongs to the session:** when the signed-in player changes on a tab (sign-out,
or someone else signing in), `SessionCache` in `web/components/Providers.tsx` resets every query,
so nothing fetched for one player is shown to the next.

**Who can see what** (`api/app/services/visibility.py`): everyone, signed in or not, sees every
player's stats and games. A player's full name is shown to signed-in viewers only; a guest gets the
username (`UserBrief.of(user, named=False)`).

**Score range** (the overview's card between "Ranked progress" and "Activity";
`api/app/services/score_range.py`, `charts/ScoreRangeChart.tsx`): a bell curve of where the
player's next ranked score is likely to land, fitted to their last 40 ranked games at most and
shown from 10. All of the arithmetic is the API's (`GET /api/users/{username}/score-range`); the
browser only draws the curve from its centre and spread.
- A recent game counts for more: a game's weight halves every 20 games back.
- A game far from the rest, low or high, is set aside before the fit (more than three spreads
  from the median, and never one within about 9 points), so a game walked away from does not
  double the curve's width. It stays on the chart as a grey bar, counted in a line under it
  that says only "unusual": the card is public and does not guess why.
- Across is the score; up is the chance of exactly that score, on the scale of the bars (each
  score's share of the games that count). That axis has no numbers on purpose: a 13% peak reads
  as "I rarely get my usual score". The chance of a score or more is in the tooltip.
- Whole numbers only, in the figures over the chart too ("Most games" is one spread either
  side of the centre): the curve is not as exact as a decimal would claim. Its centre is not
  the "Recent average" tile's number, which is the plain mean of the last 10.

**Match history** (`/u/{username}/games`, `components/GameHistory.tsx`): every game, twenty to a
numbered page (`GET /api/games` takes `page` and answers with `total`, `page`, `pages`; a page past
the end comes back as the last one). The feeds (friends, groups) use cursors and load more as they are scrolled.
- The card's heading has two controls: All / Ranked / Custom, and one dates button
  (`components/DateRangePicker.tsx`: `ui/popover` around `ui/calendar`, which is
  react-day-picker; its today is the player's). It opens a window with the presets beside a calendar (two months from `md`, one below;
  on a phone the presets sit above it). A preset applies at once; on the calendar the first day
  pressed starts a range and the second ends it. Days after the player's today cannot be chosen,
  and a day with games has a dot under it (from the activity data, so a year back).
- The order is chosen on the list itself: "Date" and "Score" head its two columns, a press sorts
  by that column and a second press turns the order round (`aria-sort` on the heading, which is
  why the list has table roles). A score order is a ranked list: sorting by score switches the
  type to Ranked, and leaving Ranked goes back to newest first.
- All of that and the page live in the address (`web/lib/history.ts`: `type`, `dates`, `from`,
  `to`, `sort`, `page`), changed with `history.pushState` for a new page and `replaceState` for
  anything else, so Back from a game's results returns to the same page.
- Turning the page never scrolls the window: full pages are equally tall, so the page buttons
  stay under the pointer. A short last page draws the card in; that is intended.
- Days are the player's own, never the viewer's: the dates filter on the stored `local_date`,
  "Last 7 days" counts back from today where the player lives (`days` on the API), and the API's
  `today` decides which games read "Today at …" and "Yesterday at …".
- A custom game's line says what was custom about it in a small chip after the time (under it on
  a phone): "Custom", then only the settings that differ from the standard ones
  (`settingsDifferences` in `web/lib/settings.ts`). The time stays alone, so the column reads as
  a list of dates. No tooltip here.
- A ranked game whose score equals the player's record wears the crown, as in the friends' feed.

**A saved game's page** (`/results/{id}`, `components/views/ResultView.tsx`; what a line of the match
history or a feed opens): the score, player and buttons on one line, what a custom game changed, then
every problem (`components/ProblemTimes.tsx`) with its time, in the order played or slowest first.
It all lies on the page with rules between the lines: no cards here, and no column beside the list. The results a game ends on (`Results.tsx`) are separate and list only the slowest five.
- A problem is "Slow" at twice the game's median time or more and "Fast" at half of it or less
  (`web/lib/pace.ts`), worked out in the browser. Always by the median, never a fixed number of
  problems: an evenly played game has none flagged, and neither has one of under five problems.
- The dashed line down the bars is that median. The bars' scale stops at six times it, so one
  problem the player was stuck on does not flatten the rest.
  On a phone, a game with long problems ("9999 × 9999 = 99980001") is listed without the bars.
- A custom game's page lists only what differs from the standard settings, each with the ranked
  value beside it (`settingsChanges` in `web/lib/settings.ts`).
- "Share" is there for everyone: the text says "I scored" to the game's own player and gives the
  username (never the full name) to anyone else. Its link is to this page. So is the one on the
  results a game ends on, once the game is saved; until then, and for a guest, it is to the site.
- Those results have a "See all problems" link to this page under the slowest five, also only once
  the game is saved (a guest's game has no page; nor has a Versus game).

**Profile and friends:** a profile is two pages, and on a player's own profile Friends and Groups as well, under one layout (`app/u/[username]/layout.tsx`,
`components/ProfileLayout.tsx`: the header and the tabs). `/u/{username}` is the overview (tiles and
charts), `/u/{username}/games` the match history and `/u/{username}/friends` the player's friends,
each with its own view in `components/views/`. The friends page is on a player's own profile only:
nobody sees anyone else's friends list (anyone else who opens that address is sent to the
overview, a signed-out visitor before the profile has even loaded), and there is no `/friends` page.
(`/u/{username}/groups` is a fourth page, also the player's own only; see "Groups".) People are found by part of their username
(`GET /api/friends/search`, signed-in only, eight results at most) and added from the results; other
profiles show the friend button in the header. Friendship unlocks nothing: it only fills the
friends list and the feed of friends' ranked games.
- The friends page has three cards. On the left, each as tall as what is in it: "Friend
  leaderboard" first (the player and their friends by record, the player's own entry coming from
  `me` in `GET /api/friends`), then "Friend requests", which is always there, requests or not,
  split into "Incoming" and "Outgoing" (newest first, each with when it was sent; a tinted check
  accepts, a grey cross declines or cancels). Its heading holds the search field; the results
  list is exactly as wide as the field (so the buttons in it are the small accent-coloured form,
  `FriendButton compact`), and sending a request empties the field. Each friend's row on the
  leaderboard ends with a three-dot menu whose one item removes them (`ui/dropdown-menu`, not
  modal; the search results under the field are hand-made, because focus must stay in the
  field); the record sits just left
  of it. A player with no friends has no rank on their own row, and a dashed "Add a friend to
  compare" row under it that focuses the search field. "Recent games" is the feed, in its own
  column. No card has rules between its rows: spacing separates them.
- The feed is every ranked game by every friend, newest first, one to a line like a player's
  match history (`GameFeed.tsx`, which a group's recent games use too): the player, the date and time on the viewer's clock, the
  score. The time is worded as in the match history ("Today at …", "Yesterday at …", then the
  date), but today is the viewer's day here, not the friend's. Nothing is grouped or folded. The list scrolls
  inside its card and the next games arrive as its end comes near (an `IntersectionObserver` on
  the placeholder lines after the last game); the page never grows with it, and there is no
  "Show more". Beside the other cards the feed's card is as tall as its games, up to the
  bottom of the window, or to the bottom of those two cards when they run on past it (it is
  laid over its cell of the grid, not in it, so it adds nothing to the row's height; the cell
  itself is never shorter than the room down to the bottom of the window). With no games (none yet, loading or
  failed) it reaches the bottom of the window instead, whatever is beside it. On a narrow
  screen, under the other cards, the list is as tall as its games up to 480px.
  The list has no scrollbar (one would take room from the lines or sit over the scores): it
  runs down to the card's bottom edge, and the games fade out towards whichever end of the
  list is out of sight (two gradients of the card's colour, switched by an
  `IntersectionObserver` on a marker at each end). While the next games are on their way the
  list ends in two placeholder lines; if they fail, in the error and "Try again".
  While loading, the feed's card and the games page fill the window's height
  (`SkeletonRows`, `CARD_FILL` in `Skeleton.tsx`). A game whose score matches the friend's record
  wears the crown.

**Groups** (`api/app/routers/groups.py`; `components/views/ProfileGroupsView.tsx`, `GroupPanel.tsx`,
`GroupDialogs.tsx`; helpers in `web/lib/groups.ts`): a group is a leaderboard shared by up to 50
players. It is a fourth page of a player's own profile, `/u/{username}/groups`, guarded like the
friends page (`useOwnPage` in `ProfileLayout.tsx` serves both). A group's data is for its members
only: to anyone else the API answers 404, as if it did not exist. The one exception is whoever
holds its invite link, who is shown a preview (below).
- **Everyone in a group is equal**, as in a group chat: any member can rename it, share its
  invite link and remove anyone, themselves included (someone removed can come back with the
  link, which never changes; that is intended). Nobody can delete a group; the last member
  to leave takes it with them. `groups.owner_id` only records who created it, and
  `group_members.role` is written but never read (do not build on either without asking).
- **The only way in is the invite link**, `/join/{code}` (the code is ten lower-case letters
  and digits, and is never shown by itself): a page for someone who may never have seen the
  site (`views/JoinView.tsx`), in one narrow column in the middle of the window: the group's
  initial on a tinted tile (never a member's picture), its name, a card with its size, streak and record over the top five of its
  leaderboard (`GET /api/invites/{code}`; usernames only for a signed-out viewer), and one
  button in the dusty blue of every main button ("Sign up to join", with a sign-in link under it; "Join group"
  once signed in), then a line saying what the site is. It works signed out up to the point of
  joining. Nobody is added by name, and there is no field
  to type a code into. "Invite" on a group copies its link and says "Link copied" for a moment;
  nothing opens. A group's link is made with it and never changes: there is no way to reset it.
- The page: the player's groups down a sidebar (above the group on a phone; not a card: a rule
  down its right side separates it from the group, and on a phone a rule under it), the chosen one
  tinted in the accent and "New group" as the line after the last, and the chosen group beside it. Which group is in the address (`?g=`, changed with
  `pushState` like the match history); none named means the first. There is no `/groups` page.
- "New group" opens a window that asks for a name, creates the group and then shows its link
  with a copy button.
- A group shows its streak as a chip beside its name (a flame and the number; tinted while the
  streak is alive, grey at 0), two tiles (record, games in the last 7 days), the leaderboard, a
  chart and the members' recent ranked games (the friends page's feed, `GameFeed stacked`: on
  the viewer's clock, scrolling inside its card up to 480px tall, more arriving near its end). The leaderboard goes by record or by the best ranked
  score of the last 7 days (a switch; ranked in the browser, `rankMembers`), and always lists
  each member's games of the last 7 days, which counts custom games too.
- Each other member's line ends in a three-dot menu whose one item, "Remove from group",
  removes them at once, with no confirmation.
  While a group loads, `GroupSkeleton` stands in for the tiles, leaderboard, chart and feed.
- **The group streak** is days in a row on which at least one member played any game, counting
  only games since that member joined, so it is the group's own. Days are each player's stored
  `local_date`; "today" is the earliest today among the members, so the streak is not lost
  while someone still has the rest of their day.
- The chart, "Records over time" (`charts/OverlayChart.tsx`, over 30 or 90 days), plots records,
  not daily scores: a member's line is their ranked record as it stood each day, stepping up
  when it was beaten and level otherwise, so days nobody played leave no dip.
  `/groups/{id}/series` gives each member's record before the range and their best of each day
  in it; `recordDays` works out the rest. One grey line, always there, is the average of every
  member's record; over it are up to five members in colour. It starts with the viewer; others
  are added with a search field in the card's heading, beside the range control and shaped
  like it (`charts/ChartMembers.tsx`; a hand-made list, like the friends search), and taken off
  with the cross on their chip under the chart. Colour there always means a member.

**Versus** (`api/app/routers/challenges.py`; `components/views/NewChallengeView.tsx`,
`ChallengeView.tsx`, `components/ChallengeMatch.tsx`, `Standings.tsx`; `web/lib/challenge.ts`,
`useChallenge.ts`): up to 50 players (`MAX_PLAYERS`), the same seed, settings and seconds; whoever
solves the most wins. It was the 1v1, which is now its smallest case, so the code, the address
and the table still say "challenge".
- **The link is the only way in.** `/challenge` (open to guests too) sets the duration, operations
  and ranges and makes the link, `/challenge/{code}`; it is reached from "Versus" in the header ("VS" under 500px, where the row has no room for more)
  only (a result has no link to it: beside "Play again" it read as another game with the same players). Nobody is chosen and nobody is notified, so friends' and group members' menus do not
  offer it: the host sends the link themselves. Anyone who opens it, signed in or not, can join,
  at any time; then the host starts the game.
- **The players are rows** of `challenge_players` (deleted with their challenge by the database, `ON DELETE CASCADE`, so that the release before it can still delete an expired challenge after a rollback), each with a `seat` (1 for the host, then in
  order of joining). The `host_*` and `guest_*` columns of `challenges` are from when it had two
  seats; nothing reads them, and they stay because migrations never drop a column. A place is
  taken in one statement that counts the players, so a full game stays at 50 under a race.
- **Who is in a game** is decided when it starts: every player whose page is open then (and
  whoever started it) gets the challenge's `round` on their own row. Anyone else, and anyone who
  joins while a game is under way, watches its leaderboard and is in the next one they are there
  for. A player's score counts only while their row's round is the challenge's.
- `/challenge` does not wait for Clerk: its form is laid out, unseen, from the first paint, so nothing
  moves as it loads. The lobby's placeholder (`ChallengeSkeleton`) is made of the lobby's own lines.
  Both pages hang from the top (`NarrowPage fromTop`) rather than centre, and the lobby's heading and
  the line under it fit one line each on a phone: keep it so, or the content jumps as it arrives.
- Neither page puts its settings in a card: they lie on the page (`ChallengeSettings.tsx`), the
  time picked from a row of large numbers and each operation on a line with its ranges, every
  line running from the column's left edge to its right. The lobby has the same
  column and lines (`ChallengeLobby.tsx`), in every state and for every player: a heading,
  "Players" (everyone who has joined, by seat; past six the list scrolls inside itself), "Game" and the one action.
- The one button ("Create challenge link", "Copy link", "Join game", "Start the game";
  `components/ActionBar.tsx`) is always 32px under the page's content, never padded out to line
  up from page to page: the pages are about as tall as each other, so it stays near the last
  press, and making the link keeps the page's scroll (`scroll: false`) for the same reason. On a
  phone it sticks to the foot of the window until the page is scrolled to it; the footer
  always comes under it. Once someone has joined, the host's button is "Start the game" and
  "Copy link" is a link in the Players heading, since more can still join.
- The lobby, the game and the result are all `/challenge/{code}`, so a reload at any point comes
  back to the same place, and mid-game to the same problem. The clock never stops for it.
- The host can change the settings until someone joins, under the same link (`PATCH`, edited on
  the challenge's own page); after that they are fixed. Joining sends the settings that were on
  the page, and is refused (`settings_changed`) if they are no longer the ones.
- **Nothing is saved**: no `games` row, history, record or streak. A row in `challenges` lasts a
  day (`expires_at`) and is deleted, with its players, when a later challenge is made. Because nothing comes of
  them, the scores are the browsers' own counts, unlike every other game's.
- While the page is open each browser posts to `/sync` once a second: its score goes up, everyone
  else's comes down. Plain requests on purpose, not a WebSocket, so nothing between the
  browser and the API needs setting up for it. The game itself never waits for one.
- The start is sent as milliseconds from now (`starts_in_ms`), never as a time of day, because
  the browsers' clocks need not agree; `startMoment` takes off half the round trip.
  A call that gets no answer is given up for the next after 4 seconds (1.5 for a last score, which
  has 5 to arrive), so one stuck request never stops the rest. Each tab also keeps its own count
  (`zetamaxx.challengeProgress` in `sessionStorage`) for a reload between two calls.
- The result is final when every last score is in, or 5 seconds after the end without them. From
  then every page shows the server's scores, never its own count, or after a lost connection
  two players could each be told they won; the player whose answers came too late is told so.
- A score is written in one conditional statement, and a higher one still counts after `done` until
  those 5 seconds are over: the same player may have the page open twice.
- **The result is a leaderboard** (`Standings.tsx`; `standings` in `web/lib/challenge.ts`): the
  game's players by score, equal scores sharing a place (1, 1, 3), the viewer's own line tinted.
  It scrolls inside itself past seven lines, so the buttons under it stay in reach. The heading
  says how the viewer did ("You won", "Tied for 1st", "3rd place"; with two players "It's a
  draw" or the winner's name): `--ahead` for a win, `--danger` for a loss to one opponent, the
  text colour otherwise and until the result is final.
- **The next round**: on the result the host has "Play again", which starts it (countdown
  included) for everyone whose page is open: the same row, link and settings, a new seed and
  `round + 1`. There is no rematch to ask for or accept. Once the host's page is closed
  (`can_start`), any player may start it instead. Never the first game: a host who is away
  then is sending the link to someone. Each score carries its round, so a late one
  cannot count in the next game, and everything the page keeps about a game goes by round too.
- No player needs an account. One without is known by the token they got on making or
  joining the challenge (`zetamaxx.challengeTokens` in `localStorage`, the last ten), and is
  called by their seat to the others ("Player 4"; never "Guest" or "Opponent": several may be
  one); anyone signed in by their account. A host with an account gets no token.
  The browser makes its token and keeps it before joining, so a lost answer does not cost the player their place.
- The screen is the ordinary game's, with, beside the player's own score and in
  place of the dot after it, a mark: a green triangle up (ahead), a yellow dot (within one problem), a red
  triangle down (behind), in `--ahead`, `--even` and `--danger`. It measures against the best of
  the others: the leader, or the runner-up for whoever leads (`race`). With more than two
  players only the place follows it ("3rd of 12"; "3rd" on the narrowest phones): nobody else's name or score, which read as a
  second score of the player's own. With two, the opponent's name and score follow instead; one
  without an account is "Opponent" there, since "Player 2 5" reads as two figures.
  Hiding the score hides the opponent's too and leaves the mark and the place. No restart, and classic mode does not apply.
- `zetamaxx.challenge` keeps the last challenge's settings for the next one, apart from the
  player's own game settings.

**Training** (`/train`, "Train" in the header; `api/app/services/training.py`,
`web/lib/training.ts`, `components/views/TrainView.tsx`, `TrainingSession.tsx`,
`TrainingReport.tsx`): practice on the problems a player is slow at, with no clock.
- **Nothing is saved**: one `GET /api/training`, then the whole session runs in the browser. It is
  no game, and touches no record, history or streak.
- Everything comes from each player's last 50 *ranked* games. A player's "usual" is their median
  time for an operation, and slow is always against that, never against another operation or
  player. A time over 10 times the usual is ignored (they walked away).
- An operation is locked until the player has solved 20 of it in those games; its line says how
  many more it takes. A signed-out visitor is asked to sign up: without a usual time, training
  would be little different from a custom game.
- A round is 20 problems, filled in this order: the player's own slow ones (1.5 times the usual or
  more, slowest first, 12 at most so that there is always something new), random picks from the
  shared pool, the rest of their slow ones, then their next slowest (anything over the usual), so that rounds fill up even with one player on the site. Rounds follow each other
  with no break until Escape or "Finish", and the player is never told of them. An own problem solved at the usual speed sits out the
  rest of the session.
- **The shared pool** is what other players were slow on, each against their own usual, ranked so
  that several slow players outweigh one (`PRIOR_PLAYERS`, and `POOL_RATIO_CAP` on each). A player is never given a shared
  problem they have already solved in those 50 games, which is what "New" in the report means. It
  is kept in the API's memory and rebuilt at most hourly, when someone opens the page: a
  background task, one player at a time with a turn for waiting requests in between. The old pool
  is served meanwhile; after a restart there is none, so a visit waits for the first build, for
  2 seconds at most (`FIRST_BUILD_WAIT`).
- The report is the same length however long the session: a problem counts once, by its latest
  time. "Most improved" is against the player's own earlier time, so own problems only; "Slowest
  this time" is against the usual, shared problems included, from the same 1.5 times (absent when nothing is). An answer is not timed if the tab was hidden, the settings window
  open, or it took over 10 times the usual. Leaving the page drops the report.
- No cards on these pages: the start page and the report lie on the page in ruled lines, as a Versus game's
  pages do, and hang from the top. Only the signed-out page is centered.
- The chosen operations are kept in `localStorage` (`zetamaxx.trainingOff.*`), apart from the
  game's settings. Classic mode does not apply.

**Admin dashboard** (`/admin`, `components/views/AdminView.tsx`; `api/app/routers/admin.py`): for
one player only, the one whose username is `ADMIN_USERNAME` in `.env` (case ignored; unset means
nobody). There is no role in the database and no way to grant one. `require_admin`
(`api/app/auth.py`) answers 404 to anyone else, and `/api/me` carries `is_admin`, which only
decides what the web app shows: the "Admin dashboard" line in the account menu, and the page
itself (the "not found" page for anyone else). Nothing is shown at that address before the
browser knows who is asking: the page has no metadata title and waits on an empty page
(`AdminWait`), and the view sets the tab's title itself. The admin is whoever holds that
username (it follows Clerk's), so the variable must name an account that exists.
- Nothing on it counts the admin's own games.
- "Daily activity" is one card of two charts (`charts/ActivityBarChart.tsx`), one bar a day
  for every other player together, over 7, 30 or 90 days chosen once for both in the card's
  heading (so the range plainly applies to the charts, not the players under them): "Games"
  (ranked in the accent under custom in a lighter blue, by the stored `local_date`) and
  "Active players" (the different players who played). The range ends on today where it is
  latest among the players (the admin's own day does not count). Each day gets at least 8px: narrower than that (90 days on a
  phone) a chart scrolls sideways, opened at its newest days. Sign-ups are not charted:
  Clerk's dashboard has them.
- The charts and the players table scroll inside `components/SideScroll.tsx`, which fades the
  side that is out of sight.
- "Players" lists everyone else, whoever played last first (the API's order, and the table's
  when it opens). Every column's heading sorts by it, as in the match history: a press, then a
  second to turn the order round, done in the browser (`sortPlayers` in `web/lib/admin.ts`). A
  player with nothing in the sorted column (never played, no record) stays after the others
  either way. The first line is always "All players" (`totals`: every game, those of the last
  7 days, the best record, the latest game, and under "Joined" how many signed up in the last 7
  times 24 hours), whatever the order under it. "Joined" is a player's sign-up date on the viewer's clock. The lifetime and 7-day counts are of every game; the
  high score is the ranked record; "last played" is a UTC moment on the viewer's clock.

**Database:**
- SQLite with one writer: uvicorn always runs with exactly one worker, in dev and in Docker.
- Keep SQL portable (SQLAlchemy only, nothing SQLite-specific) so a move to Postgres stays possible.
- Schema changes go through a new Alembic migration (batch mode). Migrations run on API startup.
- **Migrations are additive only**: new tables, new nullable or defaulted columns, indexes. No drops
  or renames. A failed deploy restarts the previous release on the already-migrated database, and
  that older code must still work with it. (`run_migrations` leaves a database alone when it is
  stamped with a migration the running code does not know.)

**API conventions:**
- Errors are `{"error": {"code", "message"}}`, an unexpected failure included (500, `internal`).
- Mutating requests need the header `X-Requested-With: fetch` (`web/lib/api.ts` adds it).
- Response shapes are mirrored by hand in `web/lib/types.ts`; update both sides together.

**Secrets:** the Clerk keys live only in `.env`. Never commit it, and never print its contents.

**Deployment:** every push to `main` deploys (`.github/workflows/deploy.yml`): tests, image builds
in CI, images shipped over SSH, then `scripts/deploy.sh` on the server starts them, health-checks
`/api/health` through the web container and restarts the previous release if that fails.
- Docker is for production only; development never uses it. `docker-compose.yml` is the production
  stack and publishes no host ports. An nginx container outside this
  project handles TLS and reaches `zetamaxx-web` over the external `nginx-proxy` network. Never
  bind 80 or 443.
- Only the `zetamaxx-api` container mounts the data volume.
- `web/proxy.ts` forwards `/__clerk/*` to Clerk, for networks that block the `clerk.` subdomain.
  Browsers use it only when the GitHub repository secret `NEXT_PUBLIC_CLERK_PROXY_URL` is set
  (fixed into the web image at build time); Clerk's dashboard must name the same address first
  (README, "Deploy"). Keep `/__clerk/(.*)` in the matcher: Clerk's scripts are served from there.
- Secrets live in `/opt/zetamaxx/.env` on the server. The Clerk publishable key is a GitHub
  repository secret, fixed into the web image at build time. `.env.production` at the repo
  root (gitignored) is the owner's local copy of those production values; no code reads it, and
  like `.env` it must never be printed or committed.

**Footer and legal pages:**
- `/terms` and `/privacy` are markdown: `web/content/terms.md` and `privacy.md`, compiled by
  `@next/mdx` (`next.config.ts`; a `.md` file is imported as a component) and dressed by
  `web/mdx-components.tsx`, which is the only place their typography is set. Emphasis (`*…*`)
  is kept for the "Last updated" line under the title; change that date with the text.
- Both pages are worded loosely on purpose (what is stored, what it is used for and what is
  public are given as kinds of thing with examples), so that a new feature does not mean a new
  policy. Change them only when one of their few firm statements stops being true: no ads,
  nothing sold; no analytics but Cloudflare's own cookieless page counts and load timings; the email address is held by Clerk only and never shown; profiles
  and games are public; the services involved (Clerk, Cloudflare, the server); backups kept
  14 days; deleting a Clerk account leaves the games.
- `components/Footer.tsx` is in the root layout, on every page, after the page's content: one
  line, 48px tall (`--footer-h`), the mark and "© 2026 Zetamaxx" on the
  left, Terms, Privacy and GitHub on the right. A long page is scrolled to its end to reach it;
  it is never held at the window's edge over the content. The cards that fill the window
  (`CARD_FILL`, `CARD_MIN_FILL`) stop above it, so those pages still fit the window exactly.
- The game's page is the one exception. There the footer's bar (`.site-footer-bar`) is out of
  sight: while `<html>` carries `data-game`, `globals.css` fixes the `<footer>` to the foot of
  the window, 24px taller than the bar, and slides the bar up when that area is pointed at or
  the footer gets keyboard focus. The `<footer>` is what is pointed at and never moves, so the
  bar starts up a little before the pointer reaches where it will be. Only where a pointer
  can hover; on a touch screen it is an ordinary footer at the foot of that page too.
- The footer's mark sits half a pixel above the line's middle (on screens with half pixels),
  which is where the capitals of the copyright beside it are drawn; the bar's `pb-px` keeps
  that middle on a whole pixel.
  `Game` sets `data-game` in an effect and removes it on leaving; a script in `<head>`
  (`app/layout.tsx`) sets it before the first paint when `/` is opened directly.
- **A page that has been left is still in the document.** With Cache Components, Next keeps
  the previous page mounted but hidden, so CSS such as `:has([data-something])` goes on
  matching the old page's elements on the next one. What a page tells the rest of the layout
  goes on `<html>` from an effect, which is undone when the page is hidden (`data-game`,
  `data-classic`). Check such rules by clicking from one page to another, not only by opening
  a page directly.

## Next.js 16 notes

- Read the relevant guide in `web/node_modules/next/dist/docs/` before using a Next API; this
  version differs from older ones (`web/AGENTS.md`).
- The middleware file is `web/proxy.ts`. It forwards `/__clerk` and runs Clerk on every page. No page is closed to signed-out visitors there; if one ever is,
  do that check in the proxy, not in a layout: it breaks Next's development validation.
  There is no settings page: game settings are a window opened from the header
  (`components/SettingsDialog.tsx`), and account details are in Clerk's "Manage account" window
  under the avatar.
- The name on the header's account button is cut short to the room the row has for it
  (`--account-name-room` in `globals.css`, used by the button and its placeholder), and left out
  under 350px. Adding or removing anything in that row means changing those numbers.
- The header's account placeholder is the size of what will replace it, so the settings
  button beside it never moves while Clerk loads: `web/lib/accountHint.ts` keeps the last
  signed-in username in `localStorage`, a script in `<head>` (`app/layout.tsx`, hence
  `suppressHydrationWarning` on `<html>`) puts it on `<html>` before the first paint, and rules in
  `globals.css` draw the placeholder with the account button's own sizes (`lib/clerkAppearance.ts`:
  change both together). Nothing remembered means the size of "Sign in". The header clears it
  whenever Clerk says nobody is signed in. It is a layout hint only, never a sign that someone
  is signed in.
- Cache Components is on. A route with a dynamic URL part is a server `page.tsx` that wraps a client
  view in `<Suspense>`; the view reads the parameter with `useParams()`.
- After adding or removing a route, run `npx next typegen` in `web/` if `tsc` complains about
  `.next/types`.

## Design

Light and dark themes, near-monochrome, one blue accent. The colours, fonts, 12px card radius and 960px
content width are CSS variables in `web/app/globals.css`; use those rather than new values. Numbers
that change keep the text font with tabular digits (`.nums`); there is no mono font. Borders instead of shadows (the exceptions float over the page: chart tooltips, and the match
history's dates window), motion under 180 ms
on the one easing curve (`--ease`). Chart colours and line widths are in
`web/components/charts/theme.ts`.

The one blue is a dusty blue, `--accent` (`#3e6bbd` in the light theme, 5.2:1 on white; a lighter
step of it, `#86a8ea`, in the dark, where it is text on a dark card). A main button
(`Button variant="primary"`: Save, Create group, Play again) is white on `--action` (`bg-action`,
darker under the pointer), not black. `--action` is `#3e6bbd` in both themes, because the dark
theme's accent is too light for white text: so blue text and tints are `text-accent-ink` /
`bg-accent/10`, and **a blue fill under white text is always `bg-action`**, never `bg-accent` or
`bg-accent-ink`. Spacing and control heights sit on a 4px grid. Keyboard shortcuts are shown as
keycaps with `<kbd>`.

**Light and dark:** the theme is `data-theme` (`light` or `dark`) on `<html>`. It is the device's
(`prefers-color-scheme`, followed live) until the player presses the sun/moon button in the header
(`components/ThemeToggle.tsx`, between the settings button and the account); from then on it is
their choice, kept in `localStorage` (`zetamaxx.theme`), a matter of looks only and never sent to
the server. A script in `<head>` (`lib/theme.ts`, `app/layout.tsx`) sets the attribute before the
first paint. The button shows the theme the page is in (the sun in the light, the moon in the
dark) and turns over under a pointer or keyboard focus to the other one, which is what a press
brings: the same turn as `HideToggle`'s, with the same opacity switch instead of
`backface-visibility`.
- The dark palette is one block in `globals.css` (`:root[data-theme="dark"]`) that gives the same
  variables other values. Write colours as those variables and both themes follow; a literal
  colour, `bg-white` or `text-black` in a component is a bug in one of them (`text-white` over
  `bg-action` or an avatar's colour is the exception). Where a class must differ, the `dark:`
  variant follows `data-theme`, not the device.
- **Classic mode's game page is always light**, header, footer and windows included: the dark
  block and the `dark:` variant both stand down while `<html>` carries `data-classic` (which a
  script in `<head>` sets before the first paint when `/` is opened with classic mode on). The
  toggle still works there and shows the player's choice (its icons use `chosen-dark:`, which
  is `data-theme` alone): the choice applies to every other page, and a press for dark on that
  page says so in a toast, since nothing on it changes.
- The server cannot know the theme, so nothing may render differently by it in React: the toggle
  draws both icons on each side and CSS shows one.
- Charts take their colours from variables too (`--member-N`, `--heat-N`, `--chart-grey`): each
  theme has its own set of member colours, checked as a set against that theme's card, and the
  heatmap's steps run away from the card's colour (darker for more in the light, lighter in the
  dark).
- Clerk's windows are given the app's variables (`lib/clerkAppearance.ts`), so they change with
  the theme by themselves.
- The link cards, the favicon and the page's theme colour are the same in both.

**UI primitives are shadcn/ui** (style `base-nova`: Base UI underneath, not Radix), in
`web/components/ui/`, each one restyled so that its default look is the app's. They are the app's
own source now: edit them there. The app's composites sit outside that folder
(`components/layout.tsx`: `PageShell`, `TitledCard`, `EmptyState`, `ErrorNote`;
`components/Segmented.tsx`; `components/Toasts.tsx`).
- **The app's colour names win over shadcn's.** `text-muted` is the grey text colour and
  `bg-accent` / `text-accent` the blue; shadcn uses those two names for pale fills, so its stock
  `bg-muted`, `bg-accent` and `*-accent-foreground` classes must be rewritten when code is copied
  from its docs: a pale fill is `bg-bg`, grey text is `text-muted`. shadcn's other names
  (`background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted-foreground`,
  `destructive`, `input`, `ring`) are aliases of the app's palette in `globals.css`, but the
  app's own names (`bg-bg`, `bg-surface`, `text-text`, `text-danger`, `border-border`) are what
  the code is written in. Tailwind's radius scale is untouched (`rounded-lg` is 8px). There is no
  `.dark` class: see "Light and dark" below.
- Tailwind 4 borders default to the text colour, so a border always names its colour
  (`border border-border`).
- Focus is the one global outline in `globals.css`. Primitives carry no `ring-*` or
  `outline-none` of their own, except on a window or menu's container.
- Join classes with `cn` from `@/lib/utils` (it knows `rounded-card` and `max-w-content`).
  `buttonVariants({ variant, size })` is the button look for a link.
- Windows, menus and popovers ease in over 150 ms and out over 100 ms with CSS transitions on
  Base UI's `data-starting-style` / `data-ending-style` (`POPUP_MOTION` in `ui/popover.tsx`; the
  settings window slides up 6px as the page dims), each with `motion-reduce:transition-none`.
  The tooltip stays instant. Every `Button` dips to 97% while pressed; one that waits for the server
  takes `busy` (a spinner before its label, no more presses, full colour). Content that arrives in
  the page uses `.fade-in`; a line joining a list that measures itself uses `.appear` (opacity
  only). Toasts are
  sonner (`ui/sonner.tsx`), with its motion brought to 160 ms on `--ease` in `globals.css`.
- A Base UI popup keeps an Escape that closes it to itself (`stopPropagation`). That is wanted
  for the settings window and the dates window, but on the game's page Escape restarts the game,
  so a popup that must not swallow it calls `details.allowPropagation()` in `onOpenChange`
  (`CustomLabel`). A tooltip with `disableHoverablePopup` cannot be pressed either; `CustomLabel`
  gives a tap-opened box `pointer-events-auto`.
- A segmented control (`ToggleGroup`) is one Tab stop; the arrow keys move inside it. Its
  highlight slides between choices with CSS anchor positioning ("Segmented controls" in
  `globals.css`, no script): the pressed segment is the anchor of one shape behind the row.
  Without anchor positioning each segment lights up by itself; Firefox has it but cannot
  animate it, so there the shape moves at once.
- The dev server can miss an edit to `globals.css`; if a rule is not served, save the file again.
- Only primitives that something uses are kept in the folder. `Button` also has three borderless
  variants for a control in a line of a list (`quiet`, `quiet-accent`, `tint`), a `link` variant
  and two 28px sizes (`xs`, `icon-xs`).
- Base UI's tooltip sets no `aria-describedby`; `CustomLabel` keeps its own hidden description.
  The charts use Recharts directly, not shadcn's chart wrapper, which would change their look.
- Icons are the app's hand-drawn SVGs (`components/ui/icons.tsx` has the shared ones); there is no
  icon library.
- Adding a primitive: `npx shadcn@latest add <name>` in `web/`, then restyle it to these rules
  (the CLI writes shadcn's colour names, lucide icons and `import { cn } from "cn"`) and undo
  whatever it changed in `globals.css`, `layout.tsx` and the Recharts version.

**The mark and the link cards:** the mark is a z inside a clock's ring that is running down (it
starts at twelve with 72% of its time left; the spent part is the same ring, faint), in the
accent, on no tile. The drawing is written out in four places that must agree:
`components/Logo.tsx`, `app/icon.svg`, `scripts/brand.mjs` and `lib/og.tsx`.
- The favicon alone (`app/icon.svg`, `app/favicon.ico`) has a white disc behind the mark, out
  to the icon's edges, so that it shows on a dark or unselected browser tab.
- A link card is the picture a chat shows for a link to the site. There are five, all 1200×630
  on the page's grey, in the app's font.
- **The site's** (`app/opengraph-image.png`, every page that has none of its own): the mark, the
  name, one line on what the site is and a problem half answered. `scripts/brand.mjs`
  (`node scripts/brand.mjs` in `web/`; Playwright's WebKit and the network, for the font) draws
  it, with `app/apple-icon.png` and `app/favicon.ico`; run it again after changing the mark,
  the accent or the card's words, and commit what it writes.
- **A player's** (`app/u/[username]/opengraph-image.tsx`, for every page of a profile), **a
  group invite's** (`app/join/[code]/opengraph-image.tsx`), **a Versus game's**
  (`app/challenge/[code]/opengraph-image.tsx`) and **a saved game's**
  (`app/results/[gameId]/opengraph-image.tsx`) are drawn on each request by
  `ImageResponse` (`lib/og.tsx`, the layout they share): the site's mark and name over the
  subject on the left, and on the right the figures, a line to each with a small picture in the
  accent before its label and a rule between the lines. They lie on the page itself, in no box. A player's has
  their picture (the initials when it cannot be fetched in time), username, games played, the
  scores of their last ranked games as a line, and their record, recent average and streak. An
  invite's has the group's letter, name, size, streak and record: no member, and nobody as the
  sender, since the link does not say who sent it. A Versus game's (`versusCard`) has the host's picture and username
  across from an empty seat marked "You" (a plain figure and "You're invited" for a host
  without an account). It and the words beside it leave the settings out: the host can change those
  under the same link, and a chat keeps the card it first fetched. A saved game's has the player's
  picture, username and kind of game, the score set large, and the median and fastest times. An address that names nobody gets the site's
  mark and name alone.
- Those four ask the API as a signed-out visitor would (so never a full name), from the web
  server: `API_URL` must be set where the server runs, not only at build (`web/Dockerfile`).
  They are kept for ten minutes (`Cache-Control`), since the figures change.
  A player's picture is fetched by the server too: only from an `https` address, within 2.5
  seconds and under 4 MB, or the initials stand in.
- `ImageResponse` knows only a part of CSS: an element with more than one child must be a flex
  container (a string made of text and a `{value}` is two children: use one template string),
  and its only fonts are the files in `web/assets/fonts` (Inter, with its licence).
- Discord's stripe down the side of the embed is the page's theme colour, which is the accent
  (`viewport.themeColor` in `app/layout.tsx`; change it with `--accent`).
- What a chat writes beside a card is the page's `openGraph` title and description. A page
  that sets them spreads `SITE_CARD` (`lib/site.ts`) in, because its `openGraph` replaces the
  root layout's whole. A profile's comes from `generateMetadata` in its layout, which reads the
  username.
- A route whose metadata depends on its address (all of those) renders `<RequestTime />`
  (`components/RequestTime.tsx`), which draws nothing: without it Next reports "URL data in
  `generateMetadata()`" in development. `metadataBase` in `app/layout.tsx` is the site's public
  address, which a card's address is built from (in development Next uses localhost instead).

The game screen must stay instant: state in refs, one render tick, the answer advances on the
keystroke that completes it with no Enter key. Opening `/` starts nothing: the page waits
on a Start screen (`components/StartScreen.tsx`), and Start or Enter starts the first game (a seed
is prefetched meanwhile). It says which game that will be, from the saved settings: a "Ranked game"
or "Custom game" chip, the length on the problem's line, a line on how play goes, Start beside
"Change settings", a "Problems" card with each operation's ranges, and the player's record (a
sign-in prompt for a guest; for custom settings, that they set no record). That screen is seen once per visit: after it, Escape or Restart starts a
fresh game at once and Enter on the results plays again. Leaving the page mid-game and coming back
shows Start again. The settings window never starts a game from the Start screen, saved or not.
The Start screen's heading, the problem and the final score share one line, at the same height
in all three: the area over it is sized from the window (`.game-above` in `globals.css`, whose
numbers are the header's, the top bar's and the footer's heights), so on a phone, where the Start
screen and the results are taller than the window, the page scrolls and the line stays put.
Classic mode's Start screen is the end screen's band with a "Start" link at the problem's size
over a 14px line: the length, the kind of game, and a "change settings" link.

## Scope

- There are no feature flags: friends, groups and custom games are always on. Do not add a
  switch for a feature; build it or leave it out.
- Ask before adding a feature. Prefer simple, readable code; no state library beyond TanStack Query.
- Left out on purpose: public matchmaking for Versus games, a daily challenge, a global
  leaderboard, Clerk webhooks, native mobile apps.
- The schema has `owner` and `admin` group roles, but nothing reads them: group members are equal.
