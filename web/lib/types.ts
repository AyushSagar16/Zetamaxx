// Shapes returned by the API (api/app/schemas).

import type { SolvedProblem } from "./engine";
import type { GameSettings, Op } from "./settings";

/** `display_name` is null for a player without one, and always for a signed-out viewer. */
export type UserBrief = { username: string; display_name: string | null; avatar_url: string | null };

/** `is_admin` only decides whether the way to the admin dashboard is shown; the API checks for itself. */
export type Me = UserBrief & { id: string; timezone: string; timezone_set: boolean; created_at: string; is_admin: boolean };

export type GameSummary = {
  id: string;
  user: UserBrief;
  score: number;
  duration_s: number;
  is_ranked: boolean;
  settings_hash: string;
  settings: GameSettings;
  avg_ms: Record<Op, number | null>;
  /** The moment it finished, in UTC, e.g. "2026-11-25T03:41:05Z". */
  finished_at: string;
  /** Wall-clock time in the player's own timezone, e.g. "2026-11-24T22:41:05". */
  local_finished_at: string;
  local_date: string;
};

export type GameDetail = GameSummary & { problems: SolvedProblem[] };

/** A page of a feed: there is more while `next_cursor` is set. */
export type Page<T> = { items: T[]; next_cursor: string | null };

/** A numbered page of one player's match history (`GET /games`). `total` counts the games that
 *  match the filters on every page together; `page` is the last page when a later one was asked
 *  for; `today` is the player's own date now, for "Today" and "Yesterday". */
export type GameHistory = { items: GameSummary[]; total: number; page: number; pages: number; today: string };

/** The `sort` parameter of `/games`. Games with the same score come newest first. */
export type GameSort = "newest" | "oldest" | "score_desc" | "score_asc";

/** Open to everyone. A signed-out viewer gets `user.display_name` as null.
 *  The scores (`pb`, `games`, `recent_avg`, `improvement`) are for ranked games only;
 *  `total_games`, `streak` and `last_played` count custom games as well. */
export type Stats = {
  user: UserBrief;
  is_self: boolean;
  pb: number | null;
  games: number;
  total_games: number;
  recent_avg: number | null;
  improvement: number | null;
  streak: number;
  last_played: string | null;
};

/** One score on the profile's "Score range" chart. `games` of the recent games ended on it and
 *  count towards the curve; `excluded` more were set aside as unusual. Each has its share of
 *  the games that count (weighted: a recent game counts for more). `exact` and `at_least` are
 *  the curve's chances of that score and of that score or more, from 0 to 1. */
export type ScoreRangeRow = {
  score: number;
  games: number;
  share: number;
  excluded: number;
  excluded_share: number;
  exact: number;
  at_least: number;
};
/** The curve fitted to a player's last `games` ranked games (`window` at most): its centre and
 *  spread, the scores one spread either side (`low`, `high`), and a row for every score on
 *  the chart's axis. `record_chance` is the chance of a score above the record. */
export type FittedScoreRange = {
  window: number;
  needed: number;
  games: number;
  excluded: number;
  record: number;
  centre: number;
  spread: number;
  low: number;
  high: number;
  record_chance: number;
  scores: ScoreRangeRow[];
};
/** Under `needed` ranked games there is no curve yet. */
export type ScoreRange =
  | FittedScoreRange
  | { window: number; needed: number; games: number; record: number | null; centre: null; scores: [] };

/** Ranges of a group's chart. */
export type RangeKey = "30d" | "90d";

/** Ranges of the profile's progress chart. */
export type ProgressRange = "games" | "30d" | "90d";
export type SeriesPoint = { date: string; best: number; avg: number; games: number; rolling_avg: number };
/** One game, at the player's local time, e.g. "2026-11-24T22:41:05". */
export type GamePoint = { at: string; score: number; rolling_avg: number };
/** The "games" range has one point for each of the last 25 games; the day ranges have one per day. */
export type Series = { range: ProgressRange; from: string; to: string } & (
  | { per: "game"; points: GamePoint[] }
  | { per: "day"; points: SeriesPoint[] }
);
export type Activity = { days: { date: string; games: number }[]; total: number };

/** One of the player's groups, for the list of them. */
export type GroupSummary = { id: string; name: string; member_count: number };
/** A member with the leaderboard's figures: their record and their best of the last seven days
 *  (ranked games), how many games of any kind they played in those days, and the moment of
 *  their last game, in UTC. */
export type GroupMember = {
  user: UserBrief;
  joined_at: string;
  pb: number | null;
  week_best: number | null;
  week_games: number;
  last_played_at: string | null;
};
/** `streak` is the days in a row on which at least one member played, since each joined. */
export type GroupDetail = { id: string; name: string; invite_code: string; created_at: string; streak: number; members: GroupMember[] };
/** What a group's chart of records is drawn from. `from` and `to` are the ends of the range.
 *  For each member: `before`, their record as it stood when the range began (null with no ranked
 *  game by then), and `points`, their best ranked score on each day in it they played. */
export type GroupSeries = {
  range: RangeKey;
  from: string;
  to: string;
  members: { user: UserBrief; before: number | null; points: { date: string; best: number }[] }[];
};
/** What an invite link shows before joining. `top` is the head of the leaderboard, best record
 *  first (five members at most); `record` is the best of them, null with no ranked game yet. */
export type InvitePreview = {
  group: { id: string; name: string; member_count: number; streak: number; record: number | null };
  top: { user: UserBrief; pb: number | null }[];
  already_member: boolean;
};

/** A player with their record (ranked games) and the moment of their last game, in UTC. */
export type FriendEntry = { user: UserBrief; pb: number | null; last_played_at: string | null };
export type PlayerSearch = { users: UserBrief[] };
/** A pending friend request and the moment it was sent, in UTC. */
export type FriendRequest = { user: UserBrief; requested_at: string };
export type Friends = { me: FriendEntry; friends: FriendEntry[]; incoming: FriendRequest[]; outgoing: FriendRequest[] };

/** One player of a Versus game. `user` is null for someone playing without an account, who is
 *  then known by their `seat` (1 for the host, then in order of joining). `playing` is whether
 *  they are in the game under way or just over, which someone who joined after its start is not;
 *  `score` is 0 for them. `here` is whether their page is open now. */
export type ChallengePlayer = { id: string; seat: number; user: UserBrief | null; host: boolean; playing: boolean; score: number; here: boolean };
/** A Versus game as the one asking sees it. `phase`: "open" until the host starts it, "playing"
 *  from the countdown until every last score is in, then "finished" until the next round starts.
 *  `round` is 1, and one more with each game after the first.
 *  `role` is null for anyone who has not joined, and `me` the `id` of their own player otherwise.
 *  `can_start` is whether the one asking may start the next game now: the host, or any player
 *  once the host has left. `starts_in_ms` is counted from the moment of the answer, and negative
 *  once the game is under way. */
export type Challenge = {
  code: string;
  settings: GameSettings;
  phase: "open" | "playing" | "finished";
  round: number;
  role: "host" | "player" | null;
  me: string | null;
  players: ChallengePlayer[];
  can_start: boolean;
  full: boolean;
  seed: number | null;
  starts_in_ms: number | null;
};

/** Ranges of the admin dashboard's chart. */
export type AdminRange = "7d" | "30d" | "90d";
/** One player on the admin dashboard. `games` is every game ever and `week_games` those of
 *  the player's own last 7 days (custom games too); `pb` is the ranked
 *  record; `last_played_at` and `created_at` (when they signed up) are UTC moments. */
export type AdminUser = {
  user: UserBrief;
  games: number;
  week_games: number;
  pb: number | null;
  last_played_at: string | null;
  created_at: string;
};
/** Every player but the admin, whoever played last first. */
export type AdminUsers = { users: AdminUser[] };
/** One day for everyone but the admin together: the games played (`ranked` and `custom` add up
 *  to `games`) and how many different players played. */
export type AdminDay = { date: string; games: number; ranked: number; custom: number; players: number };
/** Every day of the range is present. */
export type AdminActivity = { range: AdminRange; days: AdminDay[] };

/** What a training session is made from (GET /api/training). `usual` is the player's median time
 *  for an operation, null until they have solved enough of it in ranked games; `needed` is how many
 *  more that takes. `own` are problems slower than that, with the time they took in games, 100 of an
 *  operation at most; the `slow` ones come before the `shared` ones, which other players were slow
 *  on. `slow_count` is how many slow ones the player has in all. */
export type TrainingLists = {
  usual: Record<Op, number | null>;
  needed: Record<Op, number>;
  slow_count: Record<Op, number>;
  own: { op: Op; a: number; b: number; ms: number; slow: boolean }[];
  shared: { op: Op; a: number; b: number }[];
};
