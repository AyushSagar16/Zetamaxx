"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChallengeMatch } from "@/components/ChallengeMatch";
import { ChallengeTerms } from "@/components/ChallengeSettings";
import { CheckIcon } from "@/components/FriendButton";
import { ResultsDetails } from "@/components/Results";
import { Skeleton } from "@/components/Skeleton";
import { Versus } from "@/components/Versus";
import { ChallengeForm, FORM_WIDTH, FormHeading } from "@/components/views/NewChallengeView";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, errorMessage } from "@/lib/api";
import { challengeLink, playerName, sides } from "@/lib/challenge";
import type { SolvedProblem } from "@/lib/engine";
import { useMe } from "@/lib/hooks";
import type { Challenge } from "@/lib/types";
import { useChallenge } from "@/lib/useChallenge";
import { cn } from "@/lib/utils";

/** The page's one button, as wide as the column. */
const ACTION = "h-11 w-full rounded-card";
const LINK = "text-accent-ink underline-offset-4 hover:underline";

export function ChallengeSkeleton() {
  return (
    <NarrowPage busy>
      <div className="flex flex-col items-center" aria-hidden="true">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-2 h-8 w-64" />
        <Skeleton className="mt-8 h-24 w-full" />
      </div>
      <Skeleton className="mt-6 h-11 rounded-card" />
      <Skeleton className="mx-auto mt-10 h-10 w-32" />
      <Skeleton className="mx-auto mt-3 h-10 w-44" />
    </NarrowPage>
  );
}

/** A player's own game as their page counted it, once its clock has run out. */
type Played = { round: number; score: number; problems: SolvedProblem[] };

/** A challenge that cannot be played: why not, and somewhere to go. */
function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <NarrowPage>
      <div className="text-center">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted">{children}</p>
        <Link href="/" className={cn(buttonVariants({ variant: "secondary" }), "mt-6")}>
          Play a game
        </Link>
      </div>
    </NarrowPage>
  );
}

/** The button that copies the link. The link itself is not shown, unless the browser keeps the
 *  clipboard from the page: then it is written out under the button, to be copied by hand. */
function CopyLink({ link }: { link: string }) {
  const [state, setState] = useState<"idle" | "copied" | "blocked">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
      timer.current = setTimeout(() => setState("idle"), 1500);
    } catch {
      setState("blocked");
    }
  };
  return (
    <div className="mt-6">
      <Button variant="primary" className={ACTION} onClick={copy} data-testid="copy-link">
        {state === "copied" && <CheckIcon />}
        {state === "copied" ? "Link copied" : "Copy link"}
      </Button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Challenge link copied" : ""}
      </span>
      {state === "blocked" && (
        <p className="mt-3 text-center text-sm text-muted">
          Your browser blocked copying. Here is the link:
          <span className="mt-1 block select-all text-text [overflow-wrap:anywhere]">{link}</span>
        </p>
      )}
    </div>
  );
}

/** Everything before the game: the link for the host to send, the challenge for whoever opens
 *  it, and the wait for the host once it is accepted. */
function Lobby({
  challenge,
  act,
  refresh,
  onEdit,
}: {
  challenge: Challenge;
  act: (action: "accept" | "start") => Promise<void>;
  refresh: () => void;
  onEdit: () => void;
}) {
  const { isSignedIn } = useMe();
  const { code, phase, role, host, settings } = challenge;
  const { me, opponent } = sides(challenge);
  const action = useMutation({
    mutationFn: act,
    onError: refresh, // someone else may have just taken the seat, or the settings changed: the page then shows it
  });
  const hostName = playerName(host);

  const title =
    role === "host" ? (phase === "open" ? "Send your opponent the link" : `${playerName(opponent!)} accepted`)
    : role === "guest" ? "You're in"
    : `${hostName} challenged you`;

  return (
    <NarrowPage>
      <div className="fade-in">
        <header className="text-center" aria-live="polite">
          <p className="text-sm text-muted">1v1</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{title}</h1>
        </header>

        {role === "host" && phase === "open" && <CopyLink link={challengeLink(window.location.origin, code)} />}

        <Versus me={me} opponent={opponent} isPlayer={role !== null} className="mt-8" />

        <div className="mt-6">
          {role === "host" && phase === "ready" && (
            <>
              <Button variant="primary" autoFocus className={ACTION} disabled={action.isPending} onClick={() => action.mutate("start")} data-testid="start-challenge">
                {action.isPending ? "Starting…" : "Start the game"}
              </Button>
              {!opponent!.here && (
                <p className="mt-3 text-center text-sm text-muted">{playerName(opponent!)} may have closed the page. If you start now, they could miss it.</p>
              )}
            </>
          )}
          {role === "guest" && (
            <p className="text-center text-sm text-muted">
              The game begins when {hostName} starts it. Keep this page open.
            </p>
          )}
          {role === null && (
            <>
              <Button variant="primary" className={ACTION} disabled={action.isPending} onClick={() => action.mutate("accept")} data-testid="accept-challenge">
                {action.isPending ? "Accepting…" : "Accept challenge"}
              </Button>
              {!isSignedIn && (
                <p className="mt-3 text-center text-sm text-muted">
                  You&apos;ll play as a guest, or{" "}
                  <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/challenge/${code}`)}`} className={LINK}>
                    sign in
                  </Link>{" "}
                  first.
                </p>
              )}
            </>
          )}
          {action.isError && (
            <p role="alert" className="mt-3 text-center text-sm text-danger">
              {errorMessage(action.error)}
            </p>
          )}
        </div>

        <ChallengeTerms settings={settings} className="mt-10" />
        <p className="mt-6 text-center text-xs leading-5 text-muted">
          {role === "host" && phase === "open" ? (
            <Button variant="link" size="xs" onClick={onEdit}>
              Change settings
            </Button>
          ) : (
            "You both get the same problems. An answer counts the moment it is right, with no Enter."
          )}
        </p>
      </div>
    </NarrowPage>
  );
}

/** How it ended, and the way to another: a rematch starts as soon as both have asked for one. */
function ChallengeResult({ challenge, played, act }: { challenge: Challenge; played: Played | null; act: (action: "rematch") => Promise<void> }) {
  const rematch = useMutation({ mutationFn: () => act("rematch") });
  const { isSignedIn } = useMe();
  const { me, opponent } = sides(challenge);
  const name = playerName(opponent!);
  // The page's own count until the server has it.
  const mine = Math.max(me!.score, played?.score ?? 0);
  const theirs = opponent!.score;
  const final = challenge.phase === "finished";
  const by = Math.abs(mine - theirs);
  const title = !final ? "Time's up" : mine === theirs ? "It's a draw" : mine > theirs ? "You won" : `${name} won`;
  return (
    <main className="mx-auto w-full max-w-content flex-1 px-4 pb-10">
      <section className="fade-in mx-auto mt-[10vh] w-full max-w-xl" aria-label="Results">
        <header className="text-center" aria-live="polite">
          <h1 className="text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]" data-testid="challenge-result">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {!final ? `Waiting for ${name}'s final score…` : by === 0 ? "Same score" : `By ${by} ${by === 1 ? "problem" : "problems"}`}
          </p>
        </header>
        <Versus me={me} opponent={opponent} scores={{ mine, theirs }} className="mx-auto mb-4 mt-8 max-w-sm" />
        <ResultsDetails
          problems={played?.problems ?? []}
          status={
            rematch.isError ? <span className="text-danger">{errorMessage(rematch.error)}</span>
            : final && !opponent!.here ? <span>{name} has left the page</span>
            : me!.rematch ? <span>Waiting for {name} to accept the rematch…</span>
            : opponent!.rematch ? <span className="font-medium text-text">{name} wants a rematch</span>
            : <span>1v1 games aren&apos;t saved to your match history.</span>
          }
          actions={
            <>
              <Button variant="primary" disabled={!final || me!.rematch || rematch.isPending} onClick={() => rematch.mutate()} data-testid="rematch">
                {me!.rematch ? "Rematch requested" : opponent!.rematch ? "Accept rematch" : "Rematch"}
              </Button>
              <Link href={isSignedIn ? "/challenge" : "/"} className={buttonVariants({ variant: "secondary" })}>
                {isSignedIn ? "New challenge" : "Play a game"}
              </Link>
            </>
          }
        />
      </section>
    </main>
  );
}

function ChallengePage({ code }: { code: string }) {
  const { challenge, error, startAt, report, act, changeSettings, refresh } = useChallenge(code);
  // The host changing the settings, here on the challenge's own page, so an opponent who
  // accepts meanwhile is not missed: the lobby then comes back by itself.
  const [editing, setEditing] = useState(false);
  // This player's own game, once its clock has run out here.
  const [last, setLast] = useState<Played | null>(null);

  // The host is likely in another tab, sending the link: the tab's title tells them.
  const accepted = challenge?.phase === "ready" && challenge.role === "host";
  useEffect(() => {
    if (!accepted) return;
    const before = document.title;
    document.title = "Challenge accepted! · Zetamaxx";
    return () => {
      document.title = before;
    };
  }, [accepted]);

  // A result stays up after its challenge has expired.
  if (error instanceof ApiError && error.status === 404 && challenge?.phase !== "finished") {
    return <Notice title="This challenge link doesn't work">It may have expired (a challenge lasts a day), or the link may be incomplete.</Notice>;
  }
  if (!challenge) return error ? <Notice title="Couldn't load this challenge">{errorMessage(error)}</Notice> : <ChallengeSkeleton />;

  const { phase, role, seed, round } = challenge;
  const played = last?.round === round ? last : null; // not a game before the rematch
  if (role === null && phase !== "open") {
    return <Notice title="This challenge is taken">Two players are already in it. Ask for a new link to play.</Notice>;
  }
  if (phase === "open" && role === "host" && editing) {
    return (
      <NarrowPage className={FORM_WIDTH}>
        <div className="fade-in">
          <FormHeading title="Change settings">Your link stays the same, so one you&apos;ve already sent still works.</FormHeading>
          <ChallengeForm
            initial={challenge.settings}
            action="Save"
            busy="Saving…"
            onSave={async (settings) => {
              await changeSettings(settings);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </div>
      </NarrowPage>
    );
  }
  if (phase === "open" || phase === "ready") return <Lobby challenge={challenge} act={act} refresh={refresh} onEdit={() => setEditing(true)} />;
  if (phase === "playing" && !played && seed !== null && startAt !== null) {
    const { me, opponent } = sides(challenge);
    return (
      <ChallengeMatch
        key={round}
        seed={seed}
        settings={challenge.settings}
        startAt={startAt}
        savedScore={me!.score}
        opponent={opponent!}
        onScore={(score) => report(round, score)}
        onFinish={(score, problems) => {
          setLast({ round, score, problems });
          report(round, score, true);
        }}
      />
    );
  }
  return <ChallengeResult challenge={challenge} played={played} act={act} />;
}

/** What a challenge's link opens, for both players and from start to finish: the lobby, the game
 *  and the result are one address, so a reload at any point comes back to the same place. */
export function ChallengeView() {
  const { code } = useParams<{ code: string }>();
  return <ChallengePage key={code} code={code} />;
}
