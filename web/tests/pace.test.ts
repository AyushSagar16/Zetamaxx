import { describe, expect, it } from "vitest";
import { gamePace, median } from "@/lib/pace";

const game = (...times: number[]) => times.map((ms) => ({ op: "add" as const, a: 2, b: 3, ms }));
const flags = (...times: number[]) => gamePace(game(...times)).problems.map((p) => p.pace);

describe("median", () => {
  it("is the middle value, or halfway between the middle two", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([10, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe("gamePace", () => {
  it("flags twice the median and half of it, both ends included", () => {
    expect(flags(1000, 1001, 2000, 3999, 4000)).toEqual(["fast", null, null, null, "slow"]);
  });

  it("is not thrown off by one problem that took very long", () => {
    expect(flags(2000, 2000, 2000, 2000, 60_000)).toEqual([null, null, null, null, "slow"]);
  });

  it("flags nothing in an even game, or in one too short to compare", () => {
    expect(flags(2000, 2100, 2200, 2300, 2400)).toEqual([null, null, null, null, null]);
    expect(flags(500, 2000, 9000)).toEqual([null, null, null]);
    expect(flags(500, 2000, 2000, 9000)).toEqual([null, null, null, null]);
    expect(gamePace([])).toEqual({ problems: [], median: 0, slowFrom: null, fastUpTo: null });
  });

  it("numbers the problems in the order they were played", () => {
    expect(gamePace(game(5, 4, 3)).problems.map((p) => p.number)).toEqual([1, 2, 3]);
  });
});
