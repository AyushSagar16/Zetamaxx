// A training session, with no React and no network: which problems come up, in what order, and
// the report at the end. It runs from the one answer the API gave (TrainingLists), in rounds
// that follow each other until the player stops. Nothing of it is saved.

import { answerOf, displayProblem, type Problem } from "./generator";
import type { Op } from "./settings";
import { OPS } from "./settings";
import type { TrainingLists } from "./types";

export const ROUND_SIZE = 20;
/** How many of a round may be the player's own slow problems while there are shared ones to mix in:
 *  otherwise someone with many would have the same 20 over and over. */
export const SLOW_PER_ROUND = 12;
const REPORT_LINES = 5;
/** Times the usual: what counts as slow, as in SLOW in api/app/services/training.py. */
const SLOW = 1.5;
/** An answer this many times the usual was not timed on the problem: the player walked away. As there too. */
const WALKED_AWAY = 10;

/** `before` is the player's own time in games; null for a shared problem, which is new to them. */
export type TrainingProblem = Problem & { before: number | null };
/** `ms` is null when the answer could not be timed: the player had looked away, or left. */
export type TrainingSolve = { problem: TrainingProblem; ms: number | null };

const keyOf = (p: { op: Op; a: number; b: number }) => `${p.op} ${p.a} ${p.b}`;

function toProblem({ op, a, b }: { op: Op; a: number; b: number }, before: number | null): TrainingProblem {
  return { op, a, b, display: displayProblem(op, a, b), answer: answerOf(op, a, b), before };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The operations a session can be made from: unlocked, switched on, and with something to practice. */
export function trainable(lists: TrainingLists, ops: readonly Op[]): Op[] {
  return ops.filter((op) => lists.usual[op] !== null && [...lists.own, ...lists.shared].some((p) => p.op === op));
}

export class TrainingEngine {
  readonly solved: TrainingSolve[] = [];
  current: TrainingProblem;
  private readonly slow: TrainingProblem[];
  private readonly nextSlowest: TrainingProblem[];
  private readonly shared: TrainingProblem[];
  /** The player's own problems that are up to speed: they sit out the rest of the session. */
  private readonly done = new Set<string>();
  /** Shared problems that have had their turn. */
  private readonly had = new Set<string>();
  private queue: TrainingProblem[] = [];
  private shownAt: number;
  private timed = true;

  /** `ops` must have something to practice (see `trainable`). */
  constructor(
    private readonly lists: TrainingLists,
    ops: readonly Op[],
    now: number,
    private readonly random: () => number = Math.random,
  ) {
    const ratio = (p: { op: Op; ms: number }) => p.ms / lists.usual[p.op]!;
    const own = lists.own.filter((p) => ops.includes(p.op)).sort((x, y) => ratio(y) - ratio(x));
    this.slow = own.filter((p) => p.slow).map((p) => toProblem(p, p.ms));
    this.nextSlowest = own.filter((p) => !p.slow).map((p) => toProblem(p, p.ms));
    this.shared = lists.shared.filter((p) => ops.includes(p.op)).map((p) => toProblem(p, null));
    this.shownAt = now;
    this.current = this.next(null);
  }

  /** The next round: the player's slowest problems, then shared ones they have not had, drawn at
   *  random, then the rest of their slow ones and their next slowest. When
   *  those run out, the ones already used come round again. */
  private round(): TrainingProblem[] {
    const left = (problems: TrainingProblem[]) => problems.filter((p) => !this.done.has(keyOf(p)));
    const unseen = this.shared.filter((p) => !this.had.has(keyOf(p)));
    const slow = left(this.slow);
    const fresh = [
      ...slow.slice(0, SLOW_PER_ROUND),
      ...shuffled(unseen, this.random),
      ...slow.slice(SLOW_PER_ROUND),
      ...left(this.nextSlowest),
    ];
    // What has had its turn, or is up to speed, only fills a round that would otherwise be short.
    const used = [...this.slow, ...this.shared, ...this.nextSlowest].filter((p) => !fresh.includes(p));
    return shuffled([...fresh, ...shuffled(used, this.random)].slice(0, ROUND_SIZE), this.random);
  }

  private next(last: TrainingProblem | null): TrainingProblem {
    if (this.queue.length === 0) {
      this.queue = this.round();
      // Not the same problem twice in a row, from the end of one round to the start of the next.
      if (last && this.queue.length > 1 && keyOf(this.queue[0]) === keyOf(last)) this.queue.push(this.queue.shift()!);
    }
    const problem = this.queue.shift()!;
    if (problem.before === null) this.had.add(keyOf(problem));
    return problem;
  }

  /** The player has looked away from the problem on screen, so its time would mean nothing. */
  interrupt(): void {
    this.timed = false;
  }

  /** Call on every keystroke. Returns true when `input` is the answer, and the next problem is up. */
  submit(input: string, now: number): boolean {
    const problem = this.current;
    if (input !== String(problem.answer)) return false;
    const usual = this.lists.usual[problem.op]!;
    const took = Math.round(now - this.shownAt);
    const ms = this.timed && took <= WALKED_AWAY * usual ? took : null;
    this.solved.push({ problem, ms });
    if (problem.before !== null && ms !== null && ms <= usual) this.done.add(keyOf(problem));
    this.current = this.next(problem);
    this.shownAt = now;
    this.timed = true;
    return true;
  }
}

/** One problem in the report. `now` is the latest time it was solved in. */
export type TrainingLine = { problem: TrainingProblem; now: number; usual: number };
export type TrainingReport = {
  solved: number;
  /** The time spent on the answers that were timed. */
  totalMs: number;
  /** One for each operation that came up. `now` is the median, as the usual time is; null if nothing was timed. */
  ops: { op: Op; solved: number; usual: number; now: number | null }[];
  improved: TrainingLine[];
  stillSlow: TrainingLine[];
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((x, y) => x - y);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Its length does not grow with the session: a problem counts once, with its latest time, and
 *  both lists of problems are short. */
export function trainingReport(solves: TrainingSolve[], usual: TrainingLists["usual"]): TrainingReport {
  const latest = new Map<string, TrainingLine>();
  for (const { problem, ms } of solves) {
    if (ms !== null) latest.set(keyOf(problem), { problem, now: ms, usual: usual[problem.op]! });
  }
  const lines = [...latest.values()];
  const gain = (line: TrainingLine) => line.now / line.problem.before!;
  const slowness = (line: TrainingLine) => line.now / line.usual;
  return {
    solved: solves.length,
    totalMs: solves.reduce((sum, { ms }) => sum + (ms ?? 0), 0),
    ops: OPS.filter((op) => solves.some((s) => s.problem.op === op)).map((op) => ({
      op,
      solved: solves.filter((s) => s.problem.op === op).length,
      usual: usual[op]!,
      now: median(lines.filter((line) => line.problem.op === op).map((line) => line.now)),
    })),
    // Only the player's own problems have an earlier time to have improved on.
    improved: lines.filter((line) => line.problem.before !== null && gain(line) < 1).sort((x, y) => gain(x) - gain(y)).slice(0, REPORT_LINES),
    stillSlow: lines.filter((line) => slowness(line) >= SLOW).sort((x, y) => slowness(y) - slowness(x)).slice(0, REPORT_LINES),
  };
}
