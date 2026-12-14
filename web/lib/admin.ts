// The admin dashboard's players table: its columns and how each one orders the list.

import type { AdminUser } from "./types";

export type AdminColumn = "last" | "joined" | "games" | "week" | "pb";
export type AdminSort = { column: AdminColumn; ascending: boolean };

/** How the table opens: whoever played last first. */
export const DEFAULT_ADMIN_SORT: AdminSort = { column: "last", ascending: false };

const WEEK_MS = 7 * 86_400_000;

/** Every player together, for the line at the head of the table: all their games, those of
 *  the last 7 days, the best record among them, the most recent game by any of them, and how
 *  many of them signed up in the 7 days before `now` (in ms). */
export function totals(players: AdminUser[], now: number): Omit<AdminUser, "user" | "created_at"> & { joined_week: number } {
  const last = players.map((player) => player.last_played_at).filter((moment) => moment !== null);
  const records = players.map((player) => player.pb).filter((pb) => pb !== null);
  return {
    games: players.reduce((sum, player) => sum + player.games, 0),
    week_games: players.reduce((sum, player) => sum + player.week_games, 0),
    pb: records.length ? Math.max(...records) : null,
    // Compared as moments, not as text: the API's timestamps need not all be written alike.
    joined_week: players.filter((player) => now - new Date(player.created_at).getTime() < WEEK_MS).length,
    last_played_at: last.length ? last.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a)) : null,
  };
}

const name = (player: AdminUser) => (player.user.display_name || player.user.username).toLowerCase();

const VALUE: Record<AdminColumn, (player: AdminUser) => number | null> = {
  last: (player) => (player.last_played_at ? new Date(player.last_played_at).getTime() : null),
  joined: (player) => new Date(player.created_at).getTime(),
  games: (player) => player.games,
  week: (player) => player.week_games,
  pb: (player) => player.pb,
};

/** The players in the chosen order (a new list). A player with nothing in the column (never
 *  played, no record) comes after everyone who has, whichever way the order runs; equals are
 *  by name. */
export function sortPlayers(players: AdminUser[], { column, ascending }: AdminSort): AdminUser[] {
  const way = ascending ? 1 : -1;
  return [...players].sort((a, b) => {
    const byName = name(a).localeCompare(name(b));
    const [x, y] = [VALUE[column](a), VALUE[column](b)];
    if (x === null || y === null) return x === y ? byName : x === null ? 1 : -1;
    return way * (x - y) || byName;
  });
}
