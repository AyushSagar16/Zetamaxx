"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { EnterIcon } from "@/components/ui/icons";
import { FORM_WIDTH, FormHeading } from "@/components/views/NewChallengeView";
import { formatDuration, formatMs, signed } from "@/lib/format";
import { OP_LABELS } from "@/lib/settings";
import type { TrainingLine, TrainingReport as Report } from "@/lib/training";
import { useActionFocus } from "@/lib/useActionFocus";
import { cn } from "@/lib/utils";

/** A time against the usual one: "−0.60s", green when faster and red when slower. */
function Difference({ now, usual }: { now: number; usual: number }) {
  const seconds = Number(((now - usual) / 1000).toFixed(2));
  return <span className={seconds < 0 ? "text-ahead" : seconds > 0 ? "text-danger" : "text-muted"}>{signed(seconds, 2)}s</span>;
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="mt-10" aria-labelledby={id}>
      <div className="flex items-center justify-between gap-4">
        <h2 id={id} className="text-sm text-muted">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Up to five problems: each with a word on where it stood before, and its time now at the end of the line. */
function ProblemLines({ title, lines, note, children }: { title: string; lines: TrainingLine[]; note: (line: TrainingLine) => string; children?: (line: TrainingLine) => ReactNode }) {
  if (lines.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="nums mt-3 space-y-2.5 text-sm">
        {lines.map((line) => (
          <li key={line.problem.display} className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="font-medium">
              {line.problem.display} = {line.problem.answer}
            </span>
            <span className="text-muted">{note(line)}</span>
            <span className="ml-auto flex items-baseline gap-3">
              {children?.(line)}
              {formatMs(line.now)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const was = ({ problem }: TrainingLine) => (problem.before === null ? "new to you" : `was ${formatMs(problem.before)}`);

/** What a training session came to, against the player's usual times in ranked games. It lies on the
 *  page in lines, as the page before the session does. The times by operation are the result, so
 *  they are the large figures. It is about as long after two hundred problems as after twenty. */
export function TrainingReport({ report, onAgain, onChange }: { report: Report; onAgain: () => void; /** Back to the choice of operations. */ onChange: () => void }) {
  const action = useActionFocus();
  return (
    <NarrowPage fromTop className={cn(FORM_WIDTH, "pb-10")}>
      <div className="fade-in" data-testid="training-report">
        <FormHeading title={<span className="nums">{report.solved} solved</span>}>
          <span className="nums">{report.totalMs > 0 ? `In ${formatDuration(report.totalMs)}. Compared with your usual times in ranked games.` : "None of these answers were timed."}</span>
        </FormHeading>

        <div className="mt-6 flex gap-3">
          <Button
            variant="primary"
            className="h-11 flex-1"
            ref={action}
            onClick={onAgain}
            // Enter still held down from pressing Finish must not skip the report.
            onKeyDown={(event) => event.repeat && event.preventDefault()}
            aria-keyshortcuts="Enter"
            data-testid="train-again"
          >
            Train again <EnterIcon />
          </Button>
          <Link href="/" className={cn(buttonVariants({ variant: "secondary" }), "h-11 flex-1")}>
            Play a game
          </Link>
        </div>

        <Section
          title="By operation"
          aside={
            <Button variant="link" className="h-5 px-0" onClick={onChange}>
              Change operations
            </Button>
          }
        >
          <ul className="nums mt-3 divide-y divide-border border-y border-border">
            {report.ops.map(({ op, usual, now }) => (
              <li key={op} className="flex items-center justify-between gap-4 py-3">
                <div className="text-sm">
                  <p className="font-medium">{OP_LABELS[op]}</p>
                  <p className="text-muted">usually {formatMs(usual)}</p>
                </div>
                <p className="flex items-baseline gap-3">
                  <span className="text-sm">{now !== null && <Difference now={now} usual={usual} />}</span>
                  <span className="min-w-[5.5rem] text-right text-[28px] font-medium leading-tight">{formatMs(now)}</span>
                </p>
              </li>
            ))}
          </ul>
        </Section>

        <ProblemLines title="Most improved" lines={report.improved} note={was} />
        <ProblemLines title="Slowest this time" lines={report.slowest} note={was}>
          {({ now, usual }) => <span className="text-muted max-[374px]:hidden">{(now / usual).toFixed(1)}× usual</span>}
        </ProblemLines>
      </div>
    </NarrowPage>
  );
}
