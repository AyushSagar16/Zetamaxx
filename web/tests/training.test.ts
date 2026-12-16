import { describe, expect, it } from "vitest";
import { formatDuration } from "@/lib/format";
import { mulberry32 } from "@/lib/prng";
import { OPS, type Op } from "@/lib/settings";
import { ROUND_SIZE, SLOW_PER_ROUND, TrainingEngine, trainable, trainingReport, type TrainingProblem } from "@/lib/training";
import type { TrainingLists } from "@/lib/types";

const own = (op: Op, b: number, ms: number) => ({ op, a: 12, b, ms, slow: ms >= 3000 });
const many = <T,>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));

/** A player whose usual time is 2s for everything. */
function lists(part: Partial<TrainingLists> = {}): TrainingLists {
  return {
    usual: { add: 2000, sub: 2000, mul: 2000, div: 2000 },
    needed: { add: 0, sub: 0, mul: 0, div: 0 },
    slow_count: { add: 0, sub: 0, mul: 0, div: 0 },
    own: [],
    shared: [],
    ...part,
  };
}

/** Plays `count` problems, each solved in `ms`, and returns them in order. */
function play(engine: TrainingEngine, count: number, ms: number | ((p: TrainingProblem) => number), clock = { now: 0 }): TrainingProblem[] {
  return many(count, () => {
    const problem = engine.current;
    clock.now += typeof ms === "number" ? ms : ms(problem);
    expect(engine.submit(String(problem.answer), clock.now)).toBe(true);
    return problem;
  });
}

const start = (l: TrainingLists, ops: readonly Op[] = OPS, seed = 1) => new TrainingEngine(l, ops, 0, mulberry32(seed));
const names = (problems: TrainingProblem[]) => problems.map((p) => p.display);

describe("training rounds", () => {
  const slow = many(8, (i) => own("mul", 10 + i, 4000 + i));
  const shared = many(100, (i) => ({ op: "add" as const, a: 1, b: i }));
  const nextSlowest = many(30, (i) => own("mul", 50 + i, 2900 - i));

  it("puts the player's slow problems first and fills up with shared ones", () => {
    const round = play(start(lists({ own: [...slow, ...nextSlowest], shared })), ROUND_SIZE, 5000);
    expect(new Set(names(round)).size).toBe(ROUND_SIZE);
    expect(round.filter((p) => p.op === "mul").map((p) => p.b).sort()).toEqual(slow.map((p) => p.b));
    expect(round.filter((p) => p.before === null)).toHaveLength(12);
  });

  it("leaves room for shared problems when the player has many slow ones", () => {
    const round = play(start(lists({ own: many(30, (i) => own("mul", i + 2, 3000 + i)), shared })), ROUND_SIZE, 5000);
    const mine = round.filter((p) => p.before !== null);
    expect(mine).toHaveLength(SLOW_PER_ROUND);
    expect(Math.min(...mine.map((p) => p.before!))).toBe(3018); // the slowest 12 of the 30
  });

  it("fills the round with the player's slow problems when there is nothing to share", () => {
    const round = play(start(lists({ own: [...many(30, (i) => own("mul", i + 2, 3000 + i)), ...nextSlowest] })), ROUND_SIZE, 5000);
    expect(Math.min(...round.map((p) => p.before!))).toBe(3010);
  });

  it("fills up with the next slowest when there is no shared pool", () => {
    const round = play(start(lists({ own: [...slow, ...nextSlowest] })), ROUND_SIZE, 5000);
    expect(round.map((p) => p.before!).sort((x, y) => y - x).slice(8)).toEqual(nextSlowest.slice(0, 12).map((p) => p.ms));
  });

  it("rests a problem solved at the usual speed, and brings the others back", () => {
    const engine = start(lists({ own: slow, shared }));
    const clock = { now: 0 };
    const quick = (p: TrainingProblem) => (p.b < 13 && p.op === "mul" ? 2000 : 2001);
    const first = play(engine, ROUND_SIZE, quick, clock);
    const second = play(engine, ROUND_SIZE, quick, clock);
    expect(second.filter((p) => p.op === "mul").map((p) => p.b).sort()).toEqual([13, 14, 15, 16, 17]);
    // The shared ones are all new.
    const firstShared = new Set(names(first.filter((p) => p.before === null)));
    expect(second.filter((p) => p.before === null && firstShared.has(p.display))).toEqual([]);
  });

  it("goes on when everything has been used up", () => {
    const played = play(start(lists({ own: slow.slice(0, 3) })), 50, 1000);
    expect(played).toHaveLength(50);
  });

  it("brings back used problems rather than repeat the last few that are still slow", () => {
    const engine = start(lists({ own: many(20, (i) => own("mul", 10 + i, 4000)) }));
    const clock = { now: 0 };
    const quick = (p: TrainingProblem) => (p.b === 10 ? 5000 : 1000); // all but one are up to speed
    play(engine, ROUND_SIZE, quick, clock);
    const second = names(play(engine, ROUND_SIZE, quick, clock));
    expect(new Set(second).size).toBe(ROUND_SIZE);
    expect(second).toContain("12 × 10");
  });

  it("never shows a problem twice in a row", () => {
    for (let seed = 0; seed < 50; seed++) {
      const played = names(play(start(lists({ own: slow.slice(0, 2) }), OPS, seed), 40, 5000));
      expect(played.some((name, i) => name === played[i - 1])).toBe(false);
    }
  });

  it("uses only the chosen operations", () => {
    const engine = start(lists({ own: [...slow, own("div", 3, 9000)], shared }), ["mul"]);
    expect(new Set(play(engine, 30, 5000).map((p) => p.op))).toEqual(new Set(["mul"]));
  });

  it("offers only operations that are unlocked and have problems", () => {
    const l = lists({ own: slow, shared });
    expect(trainable(l, OPS)).toEqual(["add", "mul"]);
    expect(trainable(l, ["sub", "mul"])).toEqual(["mul"]);
    expect(trainable({ ...l, usual: { ...l.usual, add: null } }, OPS)).toEqual(["mul"]);
  });
});

describe("training answers", () => {
  it("waits for the right answer", () => {
    const engine = start(lists({ own: [own("mul", 9, 4000)] }));
    expect(engine.submit("10", 500)).toBe(false);
    expect(engine.submit("108", 900)).toBe(true);
    expect(engine.solved.map((s) => s.ms)).toEqual([900]);
  });

  it("does not time, or rest, a problem the player looked away from", () => {
    const engine = start(lists({ own: [own("mul", 9, 4000)] }));
    engine.interrupt();
    engine.submit("108", 1000);
    engine.submit("108", 2500);
    expect(engine.solved.map((s) => s.ms)).toEqual([null, 1500]);
  });

  it("does not time an answer the player walked away from", () => {
    const engine = start(lists({ own: [own("mul", 9, 4000)] }));
    engine.submit("108", 20_001); // the usual is 2s
    engine.submit("108", 40_001);
    expect(engine.solved.map((s) => s.ms)).toEqual([null, 20_000]);
  });
});

describe("training report", () => {
  const usual = lists().usual;
  const problem = (b: number, before: number | null, op: Op = "mul") => ({ op, a: 7, b, display: `${b}`, answer: 0, before });

  it("counts a problem once, by its latest time", () => {
    const p = problem(8, 6000);
    const report = trainingReport([{ problem: p, ms: 9000 }, { problem: p, ms: 3000 }, { problem: p, ms: null }], usual);
    expect(report).toMatchObject({ solved: 3, totalMs: 12_000, ops: [{ op: "mul", solved: 3, usual: 2000, now: 3000 }] });
    expect(report.improved.map((line) => line.now)).toEqual([3000]);
    expect(report.stillSlow.map((line) => line.now)).toEqual([3000]);
  });

  it("never lists a new problem as improved, but can as still slow", () => {
    const report = trainingReport([{ problem: problem(86, null), ms: 7000 }, { problem: problem(9, 6000), ms: 1500 }], usual);
    expect(report.improved.map((line) => line.problem.b)).toEqual([9]);
    expect(report.stillSlow.map((line) => line.problem.b)).toEqual([86]);
  });

  it("calls a problem still slow only from 1.5 times the usual", () => {
    const report = trainingReport([{ problem: problem(8, 6000), ms: 2999 }, { problem: problem(9, 6000), ms: 3000 }], usual);
    expect(report.stillSlow.map((line) => line.problem.b)).toEqual([9]);
  });

  it("stays short however long the session, with the extremes first", () => {
    const report = trainingReport(many(200, (i) => ({ problem: problem(i, 10_000), ms: 3000 + i })), usual);
    expect(report.improved.map((line) => line.now)).toEqual([3000, 3001, 3002, 3003, 3004]);
    expect(report.stillSlow.map((line) => line.now)).toEqual([3199, 3198, 3197, 3196, 3195]);
  });

  it("has no time for an operation whose answers were not timed", () => {
    expect(trainingReport([{ problem: problem(8, 6000), ms: null }], usual).ops[0].now).toBeNull();
  });
});

it("writes a duration in minutes and seconds", () => {
  expect([45_200, 59_600, 200_000].map(formatDuration)).toEqual(["45s", "1m 0s", "3m 20s"]);
});
