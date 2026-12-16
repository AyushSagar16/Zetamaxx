"use client";

import { useState } from "react";
import type { SolvedProblem } from "@/lib/engine";
import { formatMs } from "@/lib/format";
import { answerOf, displayProblem } from "@/lib/generator";
import { gamePace } from "@/lib/pace";
import { cn } from "@/lib/utils";
import { Segmented } from "./Segmented";

const ORDERS = [
  { value: "played", label: "As played" },
  { value: "slowest", label: "Slowest first" },
] as const;

/** The bars' scale ends here at most (in medians), so that one problem the player was stuck on
 *  does not flatten all the others. A longer bar stops at the edge; its time is written beside it. */
const LONGEST_BAR = 6;

/** Problems longer than this ("999 × 999 = 998001") leave no room for bars on a phone. */
const LONG_PROBLEM = 16;

const BAR: Record<"slow" | "fast" | "usual", string> = { slow: "bg-danger", fast: "bg-ahead", usual: "bg-chart-grey/50" };

/** Every problem of a saved game with the time it took, as a number and as a bar. The line down
 *  the bars is the game's median time; the problems far from it either way are flagged. */
export function ProblemTimes({ problems: solved }: { problems: SolvedProblem[] }) {
  const [order, setOrder] = useState<(typeof ORDERS)[number]["value"]>("played");
  const { problems, median, slowFrom, fastUpTo } = gamePace(solved);
  const longest = Math.max(1, Math.min(median * LONGEST_BAR, Math.max(...problems.map((p) => p.ms))));
  const along = (ms: number) => `${Math.min(100, (ms / longest) * 100)}%`;
  const textOf = (p: SolvedProblem) => [displayProblem(p.op, p.a, p.b), `= ${answerOf(p.op, p.a, p.b)}`] as const;
  // On a phone a list with long problems goes without its bars, and a problem may take two lines.
  const long = problems.some((p) => textOf(p).join(" ").length > LONG_PROBLEM);
  const rows = order === "played" ? problems : [...problems].sort((x, y) => y.ms - x.ms);

  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="nums text-sm">
          <h2 className="font-medium">Problems</h2>
          <p className="mt-0.5 text-muted">
            Median {formatMs(median)}
            {slowFrom !== null && `, slow from ${formatMs(slowFrom)}, fast up to ${formatMs(fastUpTo)}`}
          </p>
        </div>
        <Segmented label="Order of the problems" value={order} options={ORDERS} onChange={setOrder} />
      </div>
      <table className="nums w-full text-sm" data-testid="problem-times">
        <thead className="sr-only">
          <tr>
            <th scope="col">Number</th>
            <th scope="col">Problem</th>
            {/* The bars are for the eye only; the time beside them says the same. */}
            <th aria-hidden="true" className={cn(long && "max-sm:hidden")} />
            <th scope="col">Pace</th>
            <th scope="col">Time</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-y border-border">
          {rows.map((p) => {
            const [problem, answer] = textOf(p);
            return (
            <tr key={p.number} className="h-9 whitespace-nowrap" data-pace={p.pace ?? undefined}>
              <td className="w-6 text-right text-xs text-muted">{p.number}</td>
              <td className={cn("pl-4 pr-6 max-sm:pl-3 max-sm:pr-3", long && "max-sm:w-full max-sm:whitespace-normal max-sm:py-2")}>
                <span className="whitespace-nowrap">{problem}</span> <span className="whitespace-nowrap text-muted">{answer}</span>
              </td>
              <td className={cn("relative h-9 w-full", long && "max-sm:hidden")} aria-hidden="true">
                <span className={cn("absolute left-0 top-1/2 h-1 -translate-y-1/2", BAR[p.pace ?? "usual"])} style={{ width: along(p.ms) }} />
                {/* As tall as the row, so the rows' marks meet in one line down the list. */}
                <span className="absolute inset-y-0 border-l border-dashed border-muted/60" style={{ left: along(median) }} />
              </td>
              <td className={cn("min-w-11 pl-3 text-xs font-medium", p.pace === "slow" ? "text-danger" : "text-ahead")}>
                {p.pace === "slow" ? "Slow" : p.pace === "fast" ? "Fast" : null}
              </td>
              <td className="min-w-14 pl-2 text-right">{formatMs(p.ms)}</td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
