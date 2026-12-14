import { describe, expect, it } from "vitest";
import { rankMembers, recordDays } from "@/lib/groups";
import type { GroupMember } from "@/lib/types";

const user = (username: string) => ({ username, display_name: null, avatar_url: null });

describe("rankMembers", () => {
  const member = (username: string, pb: number | null, week_best: number | null): GroupMember => ({
    user: user(username),
    joined_at: "2026-06-01T00:00:00Z",
    pb,
    week_best,
    week_games: 0,
    last_played_at: null,
  });
  const members = [member("al", 40, 40), member("bea", 52, null), member("new", null, null), member("zed", 52, 31)];

  it("orders by record, shares a rank between equals and leaves out those with no score", () => {
    expect(rankMembers(members, "all").map((m) => [m.rank, m.user.username, m.score])).toEqual([
      [1, "bea", 52],
      [1, "zed", 52],
      [3, "al", 40],
      [null, "new", null],
    ]);
  });

  it("goes by the best of the week on the weekly board", () => {
    expect(rankMembers(members, "week").map((m) => [m.rank, m.user.username, m.score])).toEqual([
      [1, "al", 40],
      [2, "zed", 31],
      [null, "bea", null],
      [null, "new", null],
    ]);
  });
});

describe("recordDays", () => {
  it("follows each member's record through the range, level between the days it rose", () => {
    const days = recordDays({
      range: "30d",
      from: "2026-06-01",
      to: "2026-06-15",
      members: [
        // Starts the range with a record of 50, and only beats it once.
        {
          user: user("al"),
          before: 50,
          points: [
            { date: "2026-06-05", best: 41 },
            { date: "2026-06-10", best: 56 },
          ],
        },
        // Plays a first ranked game part of the way through.
        { user: user("bea"), before: null, points: [{ date: "2026-06-05", best: 30 }] },
        { user: user("new"), before: null, points: [] },
      ],
    });
    expect(days).toEqual([
      { date: "2026-06-01", records: { al: 50 }, avg: 50 },
      { date: "2026-06-05", records: { al: 50, bea: 30 }, avg: 40 },
      { date: "2026-06-10", records: { al: 56, bea: 30 }, avg: 43 },
      { date: "2026-06-15", records: { al: 56, bea: 30 }, avg: 43 },
    ]);
  });

  it("has no average while nobody has a record", () => {
    const days = recordDays({ range: "30d", from: "2026-06-01", to: "2026-06-15", members: [{ user: user("new"), before: null, points: [] }] });
    expect(days).toEqual([
      { date: "2026-06-01", records: {}, avg: null },
      { date: "2026-06-15", records: {}, avg: null },
    ]);
  });
});
