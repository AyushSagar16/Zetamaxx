import { describe, expect, it, vi } from "vitest";
import { challengeLink, hostOf, inviteTitle, newToken, ordinal, ownPlayer, playerName, race, readProgress, readToken, saveProgress, saveToken, standing, standings, startMoment } from "@/lib/challenge";
import { STANDARD } from "@/lib/settings";
import type { Challenge, ChallengePlayer } from "@/lib/types";

describe("standing", () => {
  it("is even within one problem, and ahead or behind past that", () => {
    expect([standing(0, 0), standing(5, 4), standing(4, 5)]).toEqual(["even", "even", "even"]);
    expect([standing(6, 4), standing(4, 6)]).toEqual(["ahead", "behind"]);
  });
});

const player = (seat: number, score: number, more: Partial<ChallengePlayer> = {}): ChallengePlayer => ({
  id: `p${seat}`,
  seat,
  user: null,
  host: seat === 1,
  playing: true,
  score,
  here: true,
  ...more,
});

describe("standings", () => {
  it("orders by score, and gives equal scores one place", () => {
    const rows = standings([player(1, 5), player(2, 9), player(3, 5), player(4, 2), player(5, 30, { playing: false })]);
    expect(rows.map((row) => [row.player.seat, row.place])).toEqual([
      [2, 1],
      [1, 2],
      [3, 2],
      [4, 4],
    ]);
  });

  it("takes the page's own count for its player", () => {
    const rows = standings([player(1, 5), player(2, 9)], { id: "p1", score: 11 });
    expect(rows.map((row) => [row.player.seat, row.score, row.place])).toEqual([
      [1, 11, 1],
      [2, 9, 2],
    ]);
  });
});

describe("race", () => {
  const others = [player(2, 9), player(3, 5), player(4, 9)];
  it("places a player among the others, against the best of them", () => {
    expect(race(7, others)).toEqual({ place: 3, of: 4, rival: others[0] });
    expect(race(9, others).place).toBe(1); // level with the leaders
    expect(race(12, others)).toEqual({ place: 1, of: 4, rival: others[0] }); // the runner-up
  });
  it("has nobody to measure against alone", () => {
    expect(race(3, [])).toEqual({ place: 1, of: 1, rival: null });
  });
});

it("counts places as they are said", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 50].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "50th"]);
});

describe("players", () => {
  const host = player(1, 3, { user: { username: "ada", display_name: "Ada L", avatar_url: null } });
  const guest = player(4, 5);
  const challenge: Challenge = { code: "abc", settings: STANDARD, phase: "playing", round: 1, role: "player", me: "p4", players: [host, guest], can_start: false, full: false, seed: 1, starts_in_ms: 0 };

  it("finds the one looking and the host", () => {
    expect([ownPlayer(challenge), hostOf(challenge)]).toEqual([guest, host]);
    expect(ownPlayer({ ...challenge, me: null })).toBeNull();
  });

  it("names a player without an account by their seat", () => {
    expect([playerName(host), playerName(guest)]).toEqual(["Ada L", "Player 4"]);
    expect([inviteTitle(host), inviteTitle(guest), inviteTitle(null)]).toEqual(["Ada L invited you to Versus", "You're invited to Versus", "You're invited to Versus"]);
  });
});

describe("startMoment", () => {
  it("counts from the middle of the round trip", () => {
    expect(startMoment(4000, 1000, 1100)).toBe(5050);
    expect(startMoment(-2500, 1000, 1100)).toBe(-1450); // already under way
  });
});

it("links to the challenge on this site", () => {
  expect(challengeLink("http://localhost:3001", "abc123")).toBe("http://localhost:3001/challenge/abc123");
});

it("keeps the tokens of the last ten challenges", () => {
  for (let i = 0; i < 12; i++) saveToken(`c${i}`, `t${i}`);
  saveToken("c5", "new");
  expect([readToken("c11"), readToken("c5"), readToken("c2")]).toEqual(["t11", "new", "t2"]);
  expect([readToken("c1"), readToken("other")]).toEqual([null, null]);
});

it("makes a token in the server's form", () => {
  const made = Array.from({ length: 50 }, newToken);
  expect(made.every((token) => /^[\w-]{43}$/.test(token))).toBe(true);
  expect(new Set(made).size).toBe(50);
});

it("remembers how far a game had got, for that game only", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
  saveProgress("abc", 2, 7);
  expect([readProgress("abc", 2), readProgress("abc", 1), readProgress("xyz", 2)]).toEqual([7, 0, 0]);
  vi.unstubAllGlobals();
});
