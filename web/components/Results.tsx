"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { slowest, type SolvedProblem } from "@/lib/engine";
import { formatMs } from "@/lib/format";
import { answerOf, displayProblem } from "@/lib/generator";
import { isStandard, type GameSettings } from "@/lib/settings";
import { Card, CardTitle } from "@/components/ui/card";
import { CustomLabel } from "./CustomLabel";

type Props = {
  score: number;
  /** False when the clock ran out with nothing answered: shown as "DNF" rather than a score of 0. */
  attempted?: boolean;
  problems: SolvedProblem[];
  settings: GameSettings;
  /** Shown under the score: PB badge, save state, sign-up prompt. */
  status?: ReactNode;
  /** Buttons under the results ("Play again"). */
  actions?: ReactNode;
  /** The saved game's id, once it has one: its own page has every problem. */
  gameId?: string;
};

// The parts of the results a game ends on (the game screen, a Versus game). A saved game has a page of
// its own with every problem on it: components/views/ResultView.tsx.

/** The line above the score that names the mode: "Ranked · 120s", or "Custom" with that
 *  game's settings behind it. */
export function ResultsMode({ settings }: Pick<Props, "settings">) {
  return (
    <p className="text-sm text-muted">
      {isStandard(settings) ? "Ranked · 120s" : <CustomLabel settings={settings} focusable />}
    </p>
  );
}

export function FinalScore({ score, attempted = true }: Pick<Props, "score" | "attempted">) {
  return (
    <p className="nums text-6xl font-medium leading-none sm:text-7xl" data-testid="final-score">
      {attempted ? score : <abbr title="Did not finish" className="no-underline">DNF</abbr>}
    </p>
  );
}

/** Everything under the score: the status line, the buttons and the slowest problems. */
export function ResultsDetails({ problems, status, actions, gameId }: Pick<Props, "problems" | "status" | "actions" | "gameId">) {
  const slow = slowest(problems, 5);
  return (
    <>
      <div className="flex min-h-7 items-center justify-center text-center text-sm text-muted" aria-live="polite">
        {status}
      </div>

      {actions && <div className="mt-6 flex justify-center gap-3">{actions}</div>}

      {slow.length > 0 && (
        <Card className="mx-auto mt-8 w-full max-w-sm sm:p-4">
          <CardTitle className="mb-2">Slowest problems</CardTitle>
          <ol className="nums space-y-1.5 text-sm">
            {slow.map((p, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span>
                  {displayProblem(p.op, p.a, p.b)} = {answerOf(p.op, p.a, p.b)}
                </span>
                <span className="text-muted">{formatMs(p.ms)}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Last on the page, because it arrives only when the game has been saved: it moves nothing. */}
      {gameId && (
        <p className="fade-in mt-4 text-center text-sm">
          <Link href={`/results/${gameId}`} className="text-accent-ink underline-offset-2 hover:underline" data-testid="all-problems">
            See all problems
          </Link>
        </p>
      )}
    </>
  );
}
