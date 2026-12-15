import { describe, expect, it, vi } from "vitest";
import { challengeLink, inviteTitle, nameInText, newToken, playerName, readProgress, readToken, saveProgress, saveToken, sides, standing, startMoment } from "@/lib/challenge";
import { STANDARD } from "@/lib/settings";
import type { Challenge } from "@/lib/types";

describe("standing", () => {
  it("is even within one problem, and ahead or behind past that", () => {
    expect([standing(0, 0), standing(5, 4), standing(4, 5)]).toEqual(["even", "even", "even"]);
    expect([standing(6, 4), standing(4, 6)]).toEqual(["ahead", "behind"]);
  });
});

describe("sides", () => {
  const host = { user: { username: "ada", display_name: "Ada L", avatar_url: null }, score: 3, here: true, rematch: false };
  const guest = { user: null, score: 5, here: true, rematch: false };
  const challenge = (role: Challenge["role"], other: Challenge["guest"] = guest): Challenge => ({
    code: "abc",
    settings: STANDARD,
    phase: "playing",
    round: 1,
    role,
    host,
    guest: other,
    seed: 1,
    starts_in_ms: 0,
  });

  it("puts whoever is looking on their own side", () => {
    expect(sides(challenge("host"))).toEqual({ me: host, opponent: guest });
    expect(sides(challenge("guest"))).toEqual({ me: guest, opponent: host });
    expect(sides(challenge(null, null))).toEqual({ me: null, opponent: host });
  });

  it("names a player without an account", () => {
    expect([playerName(host), playerName(guest)]).toEqual(["Ada L", "Opponent"]);
    expect([nameInText(host), nameInText(guest), nameInText(guest, true)]).toEqual(["Ada L", "your opponent", "Your opponent"]);
    expect([inviteTitle(host), inviteTitle(guest)]).toEqual(["Ada L challenged you to a 1v1", "You've been challenged to a 1v1"]);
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
