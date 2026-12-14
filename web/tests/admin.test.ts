import { describe, expect, it } from "vitest";
import { DEFAULT_ADMIN_SORT, sortPlayers, totals } from "@/lib/admin";
import type { AdminUser } from "@/lib/types";

function player(username: string, fields: Partial<AdminUser> = {}): AdminUser {
  return {
    user: { username, display_name: null, avatar_url: null },
    games: 0,
    week_games: 0,
    pb: null,
    last_played_at: null,
    created_at: "2026-01-01T12:00:00Z",
    ...fields,
  };
}

const PLAYERS = [
  player("cho", { games: 4, pb: 60, last_played_at: "2026-06-15T14:00:00Z" }),
  player("dee"),
  player("bob", { games: 9, pb: 55, last_played_at: "2026-06-15T15:00:00Z" }),
  player("abe"),
];
const NOW = new Date("2026-06-15T16:00:00Z").getTime();
const names = (list: AdminUser[]) => list.map((entry) => entry.user.username);

describe("totals", () => {
  it("adds the counts and takes the best record and the latest game", () => {
    const week = [...PLAYERS, player("eve", { games: 1, week_games: 1, created_at: "2026-06-10T12:00:00Z" })];
    expect(totals(week, NOW)).toEqual({ games: 14, week_games: 1, pb: 60, joined_week: 1, last_played_at: "2026-06-15T15:00:00Z" });
  });

  it("has no record and no last game when nobody has played", () => {
    expect(totals([player("abe")], NOW)).toEqual({ games: 0, week_games: 0, pb: null, joined_week: 0, last_played_at: null });
  });
});

describe("sortPlayers", () => {
  it("opens with whoever played last first, and those who never played after, by name", () => {
    expect(names(sortPlayers(PLAYERS, DEFAULT_ADMIN_SORT))).toEqual(["bob", "cho", "abe", "dee"]);
  });

  it("keeps players with nothing in the column last when the order is turned round", () => {
    expect(names(sortPlayers(PLAYERS, { column: "last", ascending: true }))).toEqual(["cho", "bob", "abe", "dee"]);
    expect(names(sortPlayers(PLAYERS, { column: "pb", ascending: true }))).toEqual(["bob", "cho", "abe", "dee"]);
  });

  it("sorts by when they signed up", () => {
    const list = [player("old"), player("new", { created_at: "2026-06-10T12:00:00Z" })];
    expect(names(sortPlayers(list, { column: "joined", ascending: false }))).toEqual(["new", "old"]);
    expect(names(sortPlayers(list, { column: "joined", ascending: true }))).toEqual(["old", "new"]);
  });

  it("sorts by a count either way, equals by name", () => {
    expect(names(sortPlayers(PLAYERS, { column: "games", ascending: false }))).toEqual(["bob", "cho", "abe", "dee"]);
    expect(names(sortPlayers(PLAYERS, { column: "games", ascending: true }))).toEqual(["abe", "dee", "cho", "bob"]);
  });
});
