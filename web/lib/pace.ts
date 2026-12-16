// How long each problem of a finished game took against the rest of that game: what the saved
// game's page flags as slow or fast.

import type { SolvedProblem } from "./engine";

export type Pace = "slow" | "fast" | null;
/** `number` is the problem's place in the game, from 1, whatever order it is listed in. */
export type PacedProblem = SolvedProblem & { number: number; pace: Pace };
/** `slowFrom` and `fastUpTo` are null for a game too short to flag anything in. */
export type GamePace = { problems: PacedProblem[]; median: number; slowFrom: number | null; fastUpTo: number | null };

/** With fewer problems than this, "the rest of the game" is too little to compare with. */
export const MIN_TO_FLAG = 5;
const SLOW_TIMES = 2;
const FAST_TIMES = 0.5;

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Slow is twice the game's median time or more, fast is half of it or less. The median, not the
 *  mean, because one problem the player was stuck on would raise the mean for all the others;
 *  and a multiple of it, not "the slowest five", so an evenly played game has nothing flagged. */
export function gamePace(problems: SolvedProblem[]): GamePace {
  const middle = median(problems.map((p) => p.ms));
  const flags = problems.length >= MIN_TO_FLAG;
  const slowFrom = flags ? middle * SLOW_TIMES : null;
  const fastUpTo = flags ? middle * FAST_TIMES : null;
  return {
    median: middle,
    slowFrom,
    fastUpTo,
    problems: problems.map((p, i) => ({
      ...p,
      number: i + 1,
      pace: slowFrom !== null && p.ms >= slowFrom ? "slow" : fastUpTo !== null && p.ms <= fastUpTo ? "fast" : null,
    })),
  };
}
