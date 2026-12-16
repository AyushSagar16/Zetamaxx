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
import { EnterIcon } from "@/components/ui/icons";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useActionFocus } from "@/lib/useActionFocus";
import { isOtherControl } from "@/lib/keys";
import { saveSettings, saveTrainingOp, useSettings, useTrainingOps } from "@/lib/prefs";
import { OPS, OP_LABELS, STANDARD, isStandard } from "@/lib/settings";
import { useSettingsOpen } from "@/lib/settingsDialog";
import { TrainingEngine, trainable, trainingReport, type TrainingReport as Report } from "@/lib/training";
import type { TrainingLists } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACTION = "h-11 w-full";

/** The page before a session, for a player: the heading never moves as the rest arrives. */
function StartPage({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <NarrowPage fromTop busy={busy} className={FORM_WIDTH}>
      <FormHeading title="Train your slow problems">
        Practice with no clock. Stop whenever you like to see how you did.
      </FormHeading>
      {children}
    </NarrowPage>
  );
}

const SECTION = "text-sm text-muted";

const SOURCES = [
  ["Your slowest problems", "First, the ones that took you 1.5× your usual time or more."],
  ["Other players' slowest", "Then ones that are new to you, mixed in with yours."],
];

/** Where a session's problems come from (lib/training.ts has the whole of it). */
function Sources() {
  return (
    <section className="mt-10" aria-labelledby="training-sources">
      <h2 id="training-sources" className={SECTION}>
        Where the problems come from
      </h2>
      <dl className="mt-3 space-y-3 text-sm">
        {SOURCES.map(([name, text]) => (
          <div key={name}>
            <dt className="font-medium">{name}</dt>
            <dd className="mt-0.5 text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Until it is known who is asking, only a browser that remembers a player (lib/accountHint.ts) is
 *  shown the placeholder: a signed-out visitor's page is laid out differently, and would jump. */
function StartSkeleton({ unsure = false }: { unsure?: boolean }) {
  return (
    <div className={cn("flex flex-1 flex-col", unsure && "invisible in-data-account:visible")}>
      <StartPage busy>
        <div aria-hidden="true">
          <h2 className={cn(SECTION, "mt-10")}>Operations</h2>
          <Skeleton className="mt-3 h-[210px]" />
          <Sources />
          <ActionBar>
            <Skeleton className="h-11" />
          </ActionBar>
        </div>
      </StartPage>
    </div>
  );
}

/** One thing to read and one to do, so it sits in the middle of the window, as an invite does. */
function SignedOut() {
  const back = `?redirect_url=${encodeURIComponent("/train")}`;
  return (
    <NarrowPage>
      <div className="appear text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Train your slow problems</h1>
        <p className="mt-3 text-sm text-muted">
          Practice the ones that take you longest in ranked games, with no clock. Training is made from your own games, so it needs an account.
        </p>
        <Link href={`/sign-up${back}`} className={cn(buttonVariants({ variant: "primary" }), ACTION, "mt-8")}>
          Sign up to train
        </Link>
        <p className="mt-3 text-sm text-muted">
          Already have an account?{" "}
          <Link href={`/sign-in${back}`} className="text-accent-ink underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </NarrowPage>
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

/** The operations, one to a line: a box to tick and how many slow problems the player has, or how
 *  far a locked one has to go. */
function Start({ lists, onStart }: { lists: TrainingLists; onStart: () => void }) {
  const action = useActionFocus();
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
        <h2 id="training-operations" className={cn(SECTION, "mt-10")}>
          Operations
        </h2>
        <ul className="mt-3 divide-y divide-border border-y border-border" aria-labelledby="training-operations">
          {OPS.map((op) => {
            const locked = lists.usual[op] === null;
            const slow = lists.slow_count[op];
            return (
              <li key={op} className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                <Label className={cn(CHECK_LABEL, locked && "text-muted")}>
                  <Checkbox checked={!locked && chosen.includes(op)} disabled={locked} onCheckedChange={(on) => saveTrainingOp(op, on)} />
                  {OP_LABELS[op]}
                </Label>
                {locked ? (
                  <p className="nums text-sm text-muted max-sm:pl-7">Solve {lists.needed[op]} more in ranked games to unlock</p>
                ) : (
                  <p className="nums text-sm text-muted">
                    {slow || "No"} slow {slow === 1 ? "problem" : "problems"}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <Sources />
        {unlocked.length === 0 ? (
          <PlayRanked />
        ) : (
          <ActionBar
            note={
              !ready && (
                <p role="alert" className="text-center text-muted">
                  {picked.length === 0 ? "Pick at least one operation." : "Nothing slow to practice here yet. Play a few more ranked games."}
                </p>
              )
            }
          >
            <Button type="submit" variant="primary" ref={action} className={ACTION} disabled={!ready} aria-keyshortcuts="Enter" data-testid="start-training">
              Start training <EnterIcon />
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
  const settingsOpen = useSettingsOpen();
  const [phase, setPhase] = useState<Phase>({ name: "start" });

  // The page stays mounted, hidden, after it is left (Cache Components): a session cut short by
  // leaving is dropped, as is a report, so that coming back begins at the start.
  const leave = useEffectEvent(() => {
    if (phase.name !== "start") setPhase({ name: "start" });
  });
  useEffect(() => () => leave(), []);

  function start(lists: TrainingLists) {
    const ops = trainable(lists, chosen);
    if (ops.length === 0) return setPhase({ name: "start" });
    // Rendered inside the press, so the answer field can take focus at once (and a phone's keyboard opens).
    // The session keeps the lists it started with, whatever is fetched meanwhile.
    flushSync(() => setPhase({ name: "training", engine: new TrainingEngine(lists, ops, performance.now()), lists }));
  }

  // Enter starts a session from anywhere on the page, not only while the button has the focus.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (phase.name === "training" || settingsOpen || !query.data || isOtherControl(event.target)) return;
    event.preventDefault();
    start(query.data);
  });
  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  if (phase.name === "training") {
    const { engine, lists } = phase;
    return (
      <TrainingSession
        engine={engine}
        onFinish={() => setPhase(engine.solved.length > 0 ? { name: "report", report: trainingReport(engine.solved, lists.usual) } : { name: "start" })}
      />
    );
  }
  // The report needs nothing more from the server, and lists that did arrive are still good when
  // fetching them again fails.
  if (phase.name === "report") {
    return <TrainingReport report={phase.report} onAgain={() => query.data && start(query.data)} onChange={() => setPhase({ name: "start" })} />;
  }
  if (query.isError && !query.data) {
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
  return <Start lists={lists} onStart={() => start(lists)} />;
}

/** Practice on the problems a player is slow at (lib/training.ts), reached from the header. */
export function TrainView() {
  const { me, isLoaded, isSignedIn } = useMe();
  if (!isLoaded) return <StartSkeleton unsure />;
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
