"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { NarrowPage, TitledCard } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { EnterIcon } from "@/components/ui/icons";
import { formatDuration, formatMs, signed } from "@/lib/format";
import { OP_LABELS } from "@/lib/settings";
import type { TrainingLine, TrainingReport as Report } from "@/lib/training";
import { cn } from "@/lib/utils";

/** A time against the usual one: "−0.60s", green when faster and red when slower. */
function Difference({ now, usual }: { now: number; usual: number }) {
  const seconds = Number(((now - usual) / 1000).toFixed(2));
  return <span className={seconds < 0 ? "text-ahead" : seconds > 0 ? "text-danger" : "text-muted"}>{signed(seconds, 2)}s</span>;
}

/** Up to five problems, each with its figures at the end of the line. */
function ProblemLines({ title, aside, lines, children }: { title: string; aside?: ReactNode; lines: TrainingLine[]; children: (line: TrainingLine) => ReactNode }) {
  if (lines.length === 0) return null;
  return (
    <TitledCard title={title} aside={aside} className="mt-4 sm:p-4">
      <ul className="nums space-y-1.5 text-sm">
        {lines.map((line) => (
          <li key={line.problem.display} className="flex justify-between gap-4">
            <span className="whitespace-nowrap">
              {line.problem.display} = {line.problem.answer}
            </span>
            <span className="whitespace-nowrap text-muted">{children(line)}</span>
          </li>
        ))}
      </ul>
    </TitledCard>
  );
}

const CELL = "py-1 pl-3 max-[374px]:pl-1.5 text-right font-normal";

/** What a training session came to, against the player's usual times in ranked games. It is
 *  about as long after two hundred problems as after twenty. */
export function TrainingReport({ report, onAgain }: { report: Report; onAgain: () => void }) {
  return (
    <NarrowPage fromTop className="max-w-md pb-10">
      <div className="fade-in" data-testid="training-report">
        <header className="text-center">
          <p className="text-sm text-muted">Training</p>
          <h1 className="mt-2 text-xl text-muted">
            <span className="nums text-6xl font-medium leading-none text-text">{report.solved}</span> solved
          </h1>
          <p className="nums mt-2 min-h-5 text-sm text-muted">{report.totalMs > 0 && `in ${formatDuration(report.totalMs)}`}</p>
        </header>

        <div className="mt-6 flex justify-center gap-3">
          <Button variant="primary" autoFocus onClick={onAgain} aria-keyshortcuts="Enter" data-testid="train-again">
            Train again <EnterIcon />
          </Button>
          <Link href="/" className={buttonVariants({ variant: "secondary" })}>
            Play a game
          </Link>
        </div>

        <TitledCard title="By operation" className="mt-8 sm:p-4">
          <table className="nums w-full text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1 text-left font-normal">
                  <span className="sr-only">Operation</span>
                </th>
                <th className={CELL}>Usual</th>
                <th className={CELL}>Now</th>
                <th className={CELL}>
                  <span className="sr-only">Difference</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {report.ops.map(({ op, usual, now }) => (
                <tr key={op}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {OP_LABELS[op]}
                  </th>
                  <td className={cn(CELL, "text-muted")}>{formatMs(usual)}</td>
                  <td className={CELL}>{formatMs(now)}</td>
                  <td className={CELL}>{now !== null && <Difference now={now} usual={usual} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TitledCard>

        <ProblemLines title="Most improved" lines={report.improved}>
          {({ problem, now }) => (
            <>
              {formatMs(problem.before)} → <span className="text-text">{formatMs(now)}</span>
            </>
          )}
        </ProblemLines>
        <ProblemLines title="Still slow" aside={<span className="text-sm text-muted max-[374px]:hidden">× your usual time</span>} lines={report.stillSlow}>
          {({ problem, now, usual }) => (
            <>
              {problem.before === null ? "New" : `was ${formatMs(problem.before)}`}
              <span className="max-[374px]:hidden"> · {(now / usual).toFixed(1)}×</span> ·{" "}
              <span className="text-text">{formatMs(now)}</span>
            </>
          )}
        </ProblemLines>
      </div>
    </NarrowPage>
  );
}
