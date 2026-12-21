# Zetamaxx

A timed arithmetic drill. You get 120 seconds of addition, subtraction, multiplication and division,
and your score is how many you solve. Sign in to save your games and track your progress.

The web app is Next.js (`web/`) and the API is FastAPI with SQLite (`api/`). Sign-in is handled by
[Clerk](https://clerk.com).

The gear button in the header opens the game settings: duration, which operations appear, and the
number ranges. A game with the standard settings is ranked; any other is a custom game, which shows
in the match history and activity but not in the record, averages or progress chart.
The same window has a "Yadu mode" checkbox (classic mode in the code): a plain game screen, with the header hidden until it
is pointed at.

A profile has Overview and Games pages, and on your own profile a Friends page: search for players
by username, send and answer friend requests, see how your record ranks among your friends', and
follow their recent ranked games.

Your own profile also has a Groups page. A group is a leaderboard you share with up to 50 people:
create one, send its invite link, and compare records, weekly bests and games played, with
a group streak (a game by anyone, every day) and a chart of how its members' records have grown. Everyone in a group
can invite and remove people.

"Versus" in the header starts a game for up to 50 players: choose the settings, send the link, and everyone who opens
it gets the same problems at the same time. Nobody needs an account. It ends in a leaderboard, and the host can start another round. Versus games are not saved to the match
history.

The terms of service and the privacy policy (`/terms`, `/privacy`) are markdown files in
`web/content/`. If you run your own copy, edit them: they name this repository as the contact.

## Run it locally

You need Node 22 or newer, [uv](https://docs.astral.sh/uv/) and a free Clerk account.

```sh
cp .env.example .env     # paste in your two Clerk development keys
make install
make dev                 # web on :3000, API on :8000
```

Open http://localhost:3000. Press Start (or Enter) to play, signed in or not.

For the keys, create an application at https://dashboard.clerk.com and copy its development
`pk_test_…` and `sk_test_…` keys into `.env`. In the dashboard, turn on Google and Email sign-in,
turn Password off, and make Username required, because profile URLs use it.

The database is one file, `data/zetamaxx.db`, created on first start.

## Commands

| Command | What it does |
|---|---|
| `make dev` | Start the API and the web app together |
| `make test` | Backend tests (pytest) and frontend unit tests (Vitest) |
| `make lint` | ruff, ESLint and the TypeScript compiler |
| `make e2e` | One browser test that plays two full games; takes about three minutes |
| `make seed` | Add sample players and about 60 days of games |
| `make reset-db` | Delete the dev database, recreate it and seed it |
| `make backup` | Write a copy of the dev database to `data/backups/` |

`make e2e` needs the Clerk development keys and creates two test users in that Clerk instance the
first time it runs.

## Deploy

Every push to `main` deploys. GitHub Actions runs the tests, builds two Docker images, copies them
to the server over SSH and starts them. If the new version fails its health check, the previous one
is started again. Docker is only used in production; development runs without it.

One-time setup:

1. In Clerk, create the production instance for your domain and add the DNS records it asks for.
   On Cloudflare, set those records to "DNS only".
2. In the GitHub repository, add four Actions secrets: `DEPLOY_HOST`, `DEPLOY_USER`,
   `DEPLOY_SSH_KEY`, and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (Clerk's `pk_live_…` key).
3. On the server, create `/opt/zetamaxx/.env` with `CLERK_SECRET_KEY` (the `sk_live_…` key) and
   `ALLOWED_ORIGINS` (the site's address, such as `https://zetamaxx.com`). Add
   `ADMIN_USERNAME` (a player's username) to give that one player the admin dashboard at `/admin`.
4. Point your nginx container at `http://zetamaxx-web:3000` over the `nginx-proxy` Docker network,
   passing the `Host` and `X-Forwarded-*` headers. The app publishes no ports of its own.

Some networks (a university's, for example) block the `clerk.` subdomain, and sign-in stops
loading there. To send Clerk's requests through the site's own address instead:

1. In the Clerk dashboard, open Domains, and under "Frontend API" choose "Set proxy configuration".
   Enter `https://<your domain>/__clerk`. The app already serves that path.
2. In the GitHub repository, add an Actions secret named `NEXT_PUBLIC_CLERK_PROXY_URL` with the
   same address, then push or re-run the deploy. Add it only after step 1: the next deploy after
   the secret exists switches every browser over.

3. In the nginx `server` block for the site, raise the response header buffers. Clerk's sign-in
   callback sends more than nginx accepts by default, and nginx answers 502 ("upstream sent too
   big header") without this:

   ```nginx
   proxy_buffer_size 32k;
   proxy_buffers 8 32k;
   proxy_busy_buffers_size 64k;
   ```

4. If you use your own Google OAuth credentials, add `https://<your domain>/__clerk/v1/oauth_callback`
   to the client's authorized redirect URIs.

Deleting the secret and deploying again switches back.

To go back one release, run `bash /opt/zetamaxx/rollback.sh` on the server. A rollback leaves the
database as it is, so migrations only ever add tables and columns.

The data lives in the `zetamaxx-data` Docker volume. For nightly backups, add this to the server's
crontab. It keeps 14 days of snapshots in `/opt/zetamaxx/backups`.

```
15 3 * * *  sh /opt/zetamaxx/backup.sh >> /opt/zetamaxx/backup.log 2>&1
```

## Working on the code

`CLAUDE.md` lists the rules and conventions to follow when changing the code.
