"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActionBar } from "@/components/ActionBar";
import { ChallengeMatch } from "@/components/ChallengeMatch";
import { GameList, LobbyListsSkeleton, PlayersList } from "@/components/ChallengeLobby";
import { CheckIcon } from "@/components/FriendButton";
import { ResultsDetails } from "@/components/Results";
import { Skeleton } from "@/components/Skeleton";
import { Versus } from "@/components/Versus";
import { ChallengeForm, FORM_WIDTH, FormHeading } from "@/components/views/NewChallengeView";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { CheckIcon as TickIcon } from "@/components/ui/icons";
import { ApiError, errorMessage } from "@/lib/api";
import { challengeLink, inviteTitle, nameInText, playerName, readProgress, sides } from "@/lib/challenge";
import type { SolvedProblem } from "@/lib/engine";
import { useMe } from "@/lib/hooks";
import type { Challenge } from "@/lib/types";
import { useChallenge } from "@/lib/useChallenge";
import { cn } from "@/lib/utils";

/** The page's one action: the same size whatever it is. */
const ACTION = "h-11 w-full";
const LINK = "text-accent-ink underline-offset-4 hover:underline";

/** The lobby's own lines with bars where the words will be, so that nothing moves when they come. */
export function ChallengeSkeleton() {
  return (
    <NarrowPage fromTop busy className={FORM_WIDTH}>
      <div aria-hidden="true">
        <Skeleton className="h-7 w-72 max-w-full sm:h-8" />
        <Skeleton className="mt-2 h-5 w-64 max-w-full" />
        <LobbyListsSkeleton />
        <ActionBar>
          <Skeleton className="h-11" />
        </ActionBar>
      </div>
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
 *  clipboard from the page: then it is written out beside the button, to be copied by hand. */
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
    <ActionBar
      note={
        state === "blocked" && (
          <p className="text-muted">
            Your browser blocked copying. Here is the link:
            <span className="mt-1 block select-all text-text [overflow-wrap:anywhere]">{link}</span>
          </p>
        )
      }
    >
      <Button variant="primary" className={ACTION} onClick={copy} data-testid="copy-link">
        {state === "copied" && <CheckIcon />}
        {state === "copied" ? "Link copied" : "Copy link"}
      </Button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Challenge link copied" : ""}
      </span>
    </ActionBar>
  );
}

/** How long the host's Start button ignores a press after it appears. It takes the place of "Copy
 *  link", and the opponent may accept just as that is being pressed. */
const START_GUARD = 700;

function StartButton({ starting, onStart }: { starting: boolean; onStart: () => void }) {
  const ready = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => (ready.current = true), START_GUARD);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Button variant="primary" autoFocus className={ACTION} busy={starting} onClick={() => ready.current && onStart()} data-testid="start-challenge">
      {starting ? "Starting…" : "Start the game"}
    </Button>
  );
}

/** A heading that starts with a player's name. It keeps to one line, as the placeholder for it
 *  does: a long name is cut short (the list of players has it in full). */
function NamedTitle({ name, children }: { name: string; children: string }) {
  return (
    <span className="flex gap-[0.25em] whitespace-nowrap">
      <span className="truncate">{name}</span>
      <span>{children}</span>
    </span>
  );
}

/** Everything before the game: the link for the host to send, the challenge for whoever opens
 *  it, and the wait for the host once it is accepted. One layout for all of them: a heading,
 *  who is playing and what, and the one thing to do. */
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
  const { opponent } = sides(challenge);
  const action = useMutation({
    mutationFn: act,
    networkMode: "always", // offline it fails and says so, rather than waiting to go through by surprise
    onError: refresh, // someone else may have just taken the seat, or the settings changed: the page then shows it
  });

  let title: ReactNode = host.user ? <NamedTitle name={playerName(host)}>challenged you to a 1v1</NamedTitle> : inviteTitle(host);
  let line = "Same problems, same time. Most solved wins.";
  if (role === "host" && phase === "open") {
    title = "Send your opponent the link";
    line = "Whoever accepts first plays you.";
  } else if (role === "host") {
    title = <NamedTitle name={nameInText(opponent!, true)}>accepted</NamedTitle>;
    line = opponent!.here ? "Start whenever you're ready." : "They may have closed the page and could miss the start.";
  } else if (role === "guest") {
    title = "You're in";
    line = "Right answers count without pressing Enter.";
  }

  return (
    <NarrowPage fromTop className={FORM_WIDTH}>
      <div className="appear">
        <div aria-live="polite" className="[overflow-wrap:anywhere]">
          <FormHeading title={title}>{line}</FormHeading>
        </div>

        <PlayersList
          challenge={challenge}
          aside={
            role === null &&
            !isSignedIn && (
              <p className="text-sm text-muted">
                Playing as a guest ·{" "}
                <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/challenge/${code}`)}`} className={LINK}>
                  Sign in
                </Link>
              </p>
            )
          }
        />
        <GameList
          settings={settings}
          aside={
            role === "host" &&
            phase === "open" && (
              <Button variant="link" className="h-5 px-0" onClick={onEdit}>
                Change settings
              </Button>
            )
          }
        />

        {role === "host" && phase === "open" ? (
          <CopyLink link={challengeLink(window.location.origin, code)} />
        ) : (
          <ActionBar
            note={
              action.isError && (
                <p role="alert" className="text-danger">
                  {errorMessage(action.error)}
                </p>
              )
            }
          >
            {role === "host" && <StartButton starting={action.isPending} onStart={() => action.mutate("start")} />}
            {role === "guest" && (
              // Where the button was, and its size, so accepting moves nothing.
              <p className="flex h-11 items-center justify-center rounded-lg bg-accent/10 px-4 text-sm font-medium text-accent-ink">
                <span className="truncate">Waiting for {nameInText(host)} to start…</span>
              </p>
            )}
            {role === null && (
              <Button variant="primary" className={ACTION} busy={action.isPending} onClick={() => action.mutate("accept")} data-testid="accept-challenge">
                {action.isPending ? "Accepting…" : "Accept challenge"}
              </Button>
            )}
          </ActionBar>
        )}
      </div>
    </NarrowPage>
  );
}

/** Asks for a rematch, or accepts the opponent's. Once asked it turns into a tinted note with a
 *  tick. It is always as wide as its longest label, so nothing beside it moves. */
function RematchButton({ asked, wanted, disabled, onAsk }: { asked: boolean; wanted: boolean; disabled: boolean; onAsk: () => void }) {
  const label = asked ? "Requested" : wanted ? "Accept rematch" : "Rematch";
  const [first] = useState(label); // the label eases in when it changes, not with the page
  return (
    <Button
      variant="primary"
      disabled={disabled || asked}
      onClick={onAsk}
      className={cn(asked && "border-transparent bg-accent/10 text-accent-ink hover:border-transparent hover:bg-accent/10 disabled:opacity-100 data-disabled:opacity-100")}
      data-testid="rematch"
    >
      <span className="grid place-items-center *:[grid-area:1/1]">
        <span className="invisible" aria-hidden="true">
          Accept rematch
        </span>
        <span key={label} className={cn("inline-flex items-center gap-1.5", label !== first && "label-in")}>
          {asked && <TickIcon drawn className="-ml-1" />}
          {label}
        </span>
      </span>
    </Button>
  );
}

/** How it ended, and the way to another: a rematch starts as soon as both have asked for one. */
function ChallengeResult({ challenge, played, act }: { challenge: Challenge; played: Played | null; act: (action: "rematch") => Promise<void> }) {
  const rematch = useMutation({ mutationFn: () => act("rematch"), networkMode: "always" });
  const { me, opponent } = sides(challenge);
  const name = nameInText(opponent!);
  const Name = nameInText(opponent!, true);
  const final = challenge.phase === "finished";
  // The page's own count until the result is final. Then it is the server's for both players, or
  // after a lost connection each could be told they won.
  const counted = played?.score ?? 0;
  const mine = final ? me!.score : Math.max(me!.score, counted);
  const theirs = opponent!.score;
  const by = Math.abs(mine - theirs);
  const title = !final ? "Time's up" : mine === theirs ? "It's a draw" : mine > theirs ? "You won" : `${playerName(opponent!)} won`;
  return (
    <main className="mx-auto w-full max-w-content flex-1 px-6 pb-10">
      <section className="fade-in mx-auto mt-[10vh] w-full max-w-xl" aria-label="Results">
        <header className="text-center" aria-live="polite">
          <h1
            className={cn("text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]", final && mine !== theirs && (mine > theirs ? "text-ahead" : "text-danger"))}
            data-testid="challenge-result"
          >
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {!final ? `Waiting for ${name}'s final score…` : by === 0 ? "Same score" : `By ${by} ${by === 1 ? "problem" : "problems"}`}
          </p>
        </header>
        <Versus me={me!} opponent={opponent!} scores={{ mine, theirs }} className="mx-auto mb-4 mt-8 max-w-sm" />
        <ResultsDetails
          problems={played?.problems ?? []}
          status={
            rematch.isError ? <span className="text-danger">{errorMessage(rematch.error)}</span>
            : final && counted > mine ? <span>Your connection dropped, so {counted - mine === 1 ? "your last answer" : `your last ${counted - mine} answers`} didn&apos;t count.</span>
            : final && !opponent!.here ? <span>{Name} has left the page</span>
            : me!.rematch ? <span>Waiting for {name} to accept the rematch…</span>
            : opponent!.rematch ? <span className="font-medium text-text">{Name} wants a rematch</span>
            : <span>1v1 games aren&apos;t saved to your match history.</span>
          }
          actions={
            <>
              <RematchButton
                // At once on the press; accepting starts the game instead, so there it stays as it is.
                asked={me!.rematch || (rematch.isPending && !opponent!.rematch)}
                wanted={opponent!.rematch}
                disabled={!final || rematch.isPending}
                onAsk={() => rematch.mutate()}
              />
              <Link href="/challenge" className={buttonVariants({ variant: "secondary" })}>
                New challenge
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
      <NarrowPage fromTop className={FORM_WIDTH}>
        <div className="appear">
          <FormHeading title="Change settings">Your link stays the same and still works.</FormHeading>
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
        savedScore={Math.max(me!.score, readProgress(code, round))}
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
