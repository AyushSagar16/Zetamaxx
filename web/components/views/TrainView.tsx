"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ActionBar } from "@/components/ActionBar";
import { CHECK_LABEL } from "@/components/SettingsFields";
import { Skeleton } from "@/components/Skeleton";
import { TrainingReport } from "@/components/TrainingReport";
import { TrainingSession } from "@/components/TrainingSession";
import { FORM_WIDTH, FormHeading } from "@/components/views/NewChallengeView";
import { ErrorNote, NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { saveSettings, saveTrainingOp, useSettings, useTrainingOps } from "@/lib/prefs";
import { OPS, OP_LABELS, STANDARD, isStandard } from "@/lib/settings";
import { TrainingEngine, trainable, trainingReport, type TrainingReport as Report } from "@/lib/training";
import type { TrainingLists } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACTION = "h-11 w-full";

/** The page before a session, whoever is looking: the heading never moves as the rest arrives. */
function StartPage({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <NarrowPage fromTop busy={busy} className={FORM_WIDTH}>
      <FormHeading title="Train your slow problems">
        The ones that take you longest in ranked games, with no clock. Stop whenever you like to see how you did.
      </FormHeading>
      {children}
    </NarrowPage>
  );
}

function StartSkeleton() {
  return (
    <StartPage busy>
      <div aria-hidden="true">
        <Skeleton className="mt-10 h-[212px]" />
        <ActionBar>
          <Skeleton className="h-11" />
        </ActionBar>
      </div>
    </StartPage>
  );
}

function SignedOut() {
  const back = `?redirect_url=${encodeURIComponent("/train")}`;
  return (
    <StartPage>
      <p className="mt-10 border-y border-border py-5 text-sm">Training is made from your own games, so it needs an account to keep them in.</p>
      <ActionBar
        note={
          <p className="text-center text-muted">
            Already have an account?{" "}
            <Link href={`/sign-in${back}`} className="text-accent-ink underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        }
      >
        <Link href={`/sign-up${back}`} className={cn(buttonVariants({ variant: "primary" }), ACTION)}>
          Sign up to train
        </Link>
      </ActionBar>
    </StartPage>
  );
}

/** For a player with every operation still locked: the way to unlock them. Only a ranked game
 *  counts, so custom settings are put back to the standard ones first. */
function PlayRanked() {
  const router = useRouter();
  const custom = !isStandard(useSettings());
  return (
    <ActionBar note={custom && <p className="text-center text-muted">This puts your game settings back to the standard ones.</p>}>
      <Button
        variant="primary"
        className={ACTION}
        onClick={() => {
          if (custom) saveSettings(STANDARD);
          router.push("/");
        }}
      >
        Play a ranked game
      </Button>
    </ActionBar>
  );
}

/** The operations, one to a line: a box to tick, or how far a locked one has to go. */
function Start({ lists, onStart }: { lists: TrainingLists; onStart: () => void }) {
  const chosen = useTrainingOps();
  const unlocked = OPS.filter((op) => lists.usual[op] !== null);
  const picked = unlocked.filter((op) => chosen.includes(op));
  const ready = trainable(lists, picked).length > 0;
  return (
    <StartPage>
      <form
        className="appear"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onStart();
        }}
      >
        <ul className="mt-10 divide-y divide-border border-y border-border" aria-label="Operations">
          {OPS.map((op) => {
            const locked = lists.usual[op] === null;
            return (
              <li key={op} className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                <Label className={cn(CHECK_LABEL, locked && "text-muted")}>
                  <Checkbox checked={!locked && chosen.includes(op)} disabled={locked} onCheckedChange={(on) => saveTrainingOp(op, on)} />
                  {OP_LABELS[op]}
                </Label>
                {locked && <p className="nums text-sm text-muted max-sm:pl-7">Solve {lists.needed[op]} more in ranked games to unlock</p>}
              </li>
            );
          })}
        </ul>
        {unlocked.length === 0 ? (
          <PlayRanked />
        ) : (
          <ActionBar
            note={
              !ready && (
                <p role="alert" className="text-center text-muted">
                  {picked.length === 0 ? "Pick at least one operation." : "Nothing slow to practise here yet. Play a few more ranked games."}
                </p>
              )
            }
          >
            <Button type="submit" variant="primary" autoFocus className={ACTION} disabled={!ready} data-testid="start-training">
              Start training
            </Button>
          </ActionBar>
        )}
      </form>
    </StartPage>
  );
}

type Phase = { name: "start" } | { name: "training"; engine: TrainingEngine; lists: TrainingLists } | { name: "report"; report: Report };

function Training({ username }: { username: string }) {
  const query = useQuery({ queryKey: ["training", username], queryFn: () => api<TrainingLists>("/training") });
  const chosen = useTrainingOps();
  const [phase, setPhase] = useState<Phase>({ name: "start" });

  // The page stays mounted, hidden, after it is left (Cache Components): a session cut short by
  // leaving is dropped, so that coming back begins at the start. A report stays.
  const leave = useEffectEvent(() => {
    if (phase.name === "training") setPhase({ name: "start" });
  });
  useEffect(() => () => leave(), []);

  function start(lists: TrainingLists) {
    const ops = trainable(lists, chosen);
    if (ops.length === 0) return setPhase({ name: "start" });
    // Rendered inside the press, so the answer field can take focus at once (and a phone's keyboard opens).
    // The session keeps the lists it started with, whatever is fetched meanwhile.
    flushSync(() => setPhase({ name: "training", engine: new TrainingEngine(lists, ops, performance.now()), lists }));
  }

  if (phase.name === "training") {
    const { engine, lists } = phase;
    return (
      <TrainingSession
        engine={engine}
        onFinish={() => setPhase(engine.solved.length > 0 ? { name: "report", report: trainingReport(engine.solved, lists.usual) } : { name: "start" })}
      />
    );
  }
  if (query.isError) {
    return (
      <StartPage>
        <ErrorNote>{errorMessage(query.error)}</ErrorNote>
        <Button className={ACTION} onClick={() => void query.refetch()}>
          Try again
        </Button>
      </StartPage>
    );
  }
  if (!query.data) return <StartSkeleton />;
  const lists = query.data;
  if (phase.name === "report") return <TrainingReport report={phase.report} onAgain={() => start(lists)} />;
  return <Start lists={lists} onStart={() => start(lists)} />;
}

/** Practice on the problems a player is slow at (lib/training.ts), reached from the header. */
export function TrainView() {
  const { me, isLoaded, isSignedIn } = useMe();
  if (!isLoaded) return <StartSkeleton />;
  if (!isSignedIn) return <SignedOut />;
  if (!me) {
    return (
      <StartPage>
        <ErrorNote>Can&apos;t load your account. Reload the page to try again.</ErrorNote>
      </StartPage>
    );
  }
  // Keyed, so that nothing of one player's session is left for the next to sign in on this tab.
  return <Training key={me.username} username={me.username} />;
}
