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
import { Standings } from "@/components/Standings";
import { Skeleton } from "@/components/Skeleton";
import { ChallengeForm, FORM_WIDTH, FormHeading } from "@/components/views/NewChallengeView";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, errorMessage } from "@/lib/api";
import { challengeLink, hostOf, inviteTitle, ordinal, ownPlayer, playerName, readProgress, standings } from "@/lib/challenge";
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

/** The same, as a link in a heading: the host's once someone has joined and the button is "Start
 *  the game", since more players can still be sent the link. */
function CopyLinkInline({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy the link:", link); // the clipboard is kept from the page
    }
  };
  return (
    <Button variant="link" className="h-5 px-0" onClick={copy} data-testid="copy-link-again">
      <span role="status">{copied ? "Link copied" : "Copy link"}</span>
    </Button>
  );
}

/** How long the host's Start button ignores a press after it appears. It takes the place of "Copy
 *  link", and the first player may join just as that is being pressed. */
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

/** Everything before the game: the link for the host to send, the invitation for whoever opens
 *  it, and the wait for the host once they have joined. One layout for all of them: a heading,
 *  who is playing and what, and the one thing to do. Someone who opens the link later, with a
 *  game under way or over, is shown the same page and plays the next round. */
function Lobby({
  challenge,
  act,
  refresh,
  onEdit,
}: {
  challenge: Challenge;
  act: (action: "join" | "start") => Promise<void>;
  refresh: () => void;
  onEdit: () => void;
}) {
  const { isSignedIn } = useMe();
  const { code, phase, role, players, settings, full } = challenge;
  const host = hostOf(challenge);
  const others = players.filter((player) => !player.host);
  const alone = others.length === 0;
  const action = useMutation({
    mutationFn: act,
    networkMode: "always", // offline it fails and says so, rather than waiting to go through by surprise
    onError: refresh, // the game may have just filled up, or the settings changed: the page then shows it
  });
  const link = challengeLink(window.location.origin, code);

  let title: ReactNode = host?.user ? <NamedTitle name={playerName(host)}>invited you to Versus</NamedTitle> : inviteTitle(host);
  let line = "Same problems, same time. Most solved wins.";
  if (role === null && full) {
    line = "This game is full: all 50 places are taken.";
  } else if (role === null && phase !== "open") {
    line = phase === "playing" ? "A game is under way. Join now to play the next one." : "Join now to play the next game.";
  } else if (role === "host" && alone) {
    title = "Send your players the link";
    line = "Up to 50 can join. You start the game.";
  } else if (role === "host") {
    title = others.length === 1 ? <NamedTitle name={playerName(others[0])}>joined</NamedTitle> : `${others.length} players joined`;
    line = others.some((player) => player.here) ? "Start whenever you're ready. More can still join." : "They may have closed the page and could miss the start.";
  } else if (role === "player") {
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
            role === "host" && !alone ? (
              <CopyLinkInline link={link} />
            ) : (
              role === null &&
              !isSignedIn && (
                <p className="text-sm text-muted">
                  Playing as a guest ·{" "}
                  <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/challenge/${code}`)}`} className={LINK}>
                    Sign in
                  </Link>
                </p>
              )
            )
          }
        />
        <GameList
          settings={settings}
          aside={
            role === "host" &&
            alone && (
              <Button variant="link" className="h-5 px-0" onClick={onEdit}>
                Change settings
              </Button>
            )
          }
        />

        {role === "host" && alone ? (
          <CopyLink link={link} />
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
            {role !== null && challenge.can_start && <StartButton starting={action.isPending} onStart={() => action.mutate("start")} />}
            {role !== null && !challenge.can_start && (
              // Where the button was, and its size, so joining moves nothing.
              <p className="flex h-11 items-center justify-center rounded-lg bg-accent/10 px-4 text-sm font-medium text-accent-ink">
                <span className="truncate">Waiting for {host?.user ? playerName(host) : "the host"} to start…</span>
              </p>
            )}
            {role === null && (
              <Button variant="primary" className={ACTION} busy={action.isPending} disabled={full} onClick={() => action.mutate("join")} data-testid="join-challenge">
                {action.isPending ? "Joining…" : full ? "Game full" : "Join game"}
              </Button>
            )}
          </ActionBar>
        )}
      </div>
    </NarrowPage>
  );
}

/** A game's leaderboard, while it is played by others and once it is over, and the way to the
 *  next one: whoever may start it has "Play again", and everyone on the page is then in it. */
function ChallengeResult({ challenge, played, act }: { challenge: Challenge; played: Played | null; act: (action: "start") => Promise<void> }) {
  const again = useMutation({ mutationFn: () => act("start"), networkMode: "always" });
  const me = ownPlayer(challenge)!;
  const host = hostOf(challenge);
  const final = challenge.phase === "finished";
  // The page's own count until the result is final. Then it is the server's for every player, or
  // after a lost connection two could each be told they won.
  const counted = played?.score ?? 0;
  const rows = standings(challenge.players, final || !me.playing ? undefined : { id: me.id, score: Math.max(me.score, counted) });
  const mine = rows.find((row) => row.player.id === me.id);
  const [first, second] = rows;
  const waiting = challenge.players.filter((player) => !player.playing && player.here && player.id !== me.id).length;

  let title = "Time's up";
  let line = "Waiting for the last scores…";
  let colour = "";
  if (!mine) {
    // Joined after the start, or away when it came: this game is only watched.
    title = !final ? "Game in progress" : !first ? "Game over" : second?.place === 1 ? "Tied for 1st" : `${playerName(first.player)} won`;
    line = "You're in the next one.";
  } else if (final) {
    const tied = rows.filter((row) => row.place === mine.place).length > 1;
    const gap = mine.place === 1 ? mine.score - (second?.score ?? mine.score) : first.score - mine.score;
    const problems = `${gap} ${gap === 1 ? "problem" : "problems"}`;
    if (mine.place === 1 && !tied) {
      title = "You won";
      colour = "text-ahead";
      line = rows.length === 1 ? "Nobody else played this one" : `By ${problems}`;
    } else if (mine.place === 1) {
      title = rows.length === 2 ? "It's a draw" : "Tied for 1st";
      line = "Same score";
    } else if (rows.length === 2) {
      title = `${playerName(first.player)} won`;
      colour = "text-danger";
      line = `By ${problems}`;
    } else {
      title = `${ordinal(mine.place)} place`;
      line = `${problems} behind ${playerName(first.player)}`;
    }
  }

  return (
    <main className="mx-auto w-full max-w-content flex-1 px-6 pb-10">
      <section className="fade-in mx-auto mt-[10vh] w-full max-w-xl" aria-label="Results">
        <header className="text-center" aria-live="polite">
          <h1 className={cn("text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]", colour)} data-testid="challenge-result">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted">{line}</p>
        </header>
        <Standings rows={rows} me={me.id} className="mx-auto mb-4 mt-8 max-w-sm" />
        {waiting > 0 && (
          <p className="mx-auto -mt-1 mb-4 max-w-sm text-center text-sm text-muted">
            {waiting === 1 ? "1 more player is" : `${waiting} more players are`} in for the next one
          </p>
        )}
        <ResultsDetails
          problems={played?.problems ?? []}
          status={
            again.isError ? <span className="text-danger">{errorMessage(again.error)}</span>
            : final && mine && counted > mine.score ? <span>Your last {counted - mine.score === 1 ? "answer" : `${counted - mine.score} answers`} arrived too late to count.</span>
            : final && !challenge.can_start ? <span>Waiting for {host?.user ? playerName(host) : "the host"} to start the next game…</span>
            : <span>Versus games aren&apos;t saved to your match history.</span>
          }
          // The one button, for whoever may start the next game. No link to a new challenge here: beside
          // "Play again" it reads as another game with the same players, which it is not.
          actions={
            challenge.can_start && (
              <Button variant="primary" busy={again.isPending} onClick={() => again.mutate()} data-testid="play-again">
                Play again
              </Button>
            )
          }
        />
      </section>
    </main>
  );
}

function ChallengePage({ code }: { code: string }) {
  const { challenge, error, startAt, report, act, changeSettings, refresh } = useChallenge(code);
  // The host changing the settings, here on the challenge's own page, so a player who
  // joins meanwhile is not missed: the lobby then comes back by itself.
  const [editing, setEditing] = useState(false);
  // This player's own game, once its clock has run out here.
  const [last, setLast] = useState<Played | null>(null);

  // The host is likely in another tab, sending the link: the tab's title tells them.
  const joined = challenge?.phase === "open" && challenge.role === "host" ? challenge.players.length - 1 : 0;
  useEffect(() => {
    if (joined === 0) return;
    const before = document.title;
    document.title = `${joined === 1 ? "1 player" : `${joined} players`} joined! · Zetamaxx`;
    return () => {
      document.title = before;
    };
  }, [joined]);

  // A result stays up after its challenge has expired.
  if (error instanceof ApiError && error.status === 404 && challenge?.phase !== "finished") {
    return <Notice title="This link doesn't work">It may have expired (a Versus game lasts a day), or the link may be incomplete.</Notice>;
  }
  if (!challenge) return error ? <Notice title="Couldn't load this game">{errorMessage(error)}</Notice> : <ChallengeSkeleton />;

  const { phase, role, seed, round } = challenge;
  const me = ownPlayer(challenge);
  const played = last?.round === round ? last : null; // not a game before this round
  if (phase === "open" && role === "host" && editing && challenge.players.length === 1) {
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
  // Until they join, whenever that is, and for everyone until the first game starts.
  if (!me || phase === "open") return <Lobby challenge={challenge} act={act} refresh={refresh} onEdit={() => setEditing(true)} />;
  if (phase === "playing" && me.playing && !played && seed !== null && startAt !== null) {
    return (
      <ChallengeMatch
        key={round}
        seed={seed}
        settings={challenge.settings}
        startAt={startAt}
        savedScore={Math.max(me.score, readProgress(code, round))}
        others={challenge.players.filter((player) => player.playing && player.id !== me.id)}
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

/** What a challenge's link opens, for every player and from start to finish: the lobby, the game
 *  and the result are one address, so a reload at any point comes back to the same place. */
export function ChallengeView() {
  const { code } = useParams<{ code: string }>();
  return <ChallengePage key={code} code={code} />;
}
