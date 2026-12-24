"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { GameEngine, type SolvedProblem } from "@/lib/engine";
import { isOtherControl } from "@/lib/keys";
import { onLateEvent, submitFinish, type SaveOutcome } from "@/lib/pending";
import { readSettings, saveHideScore, saveHideTimer, useClassic, useHideScore, useHideTimer, useSettings } from "@/lib/prefs";
import { prefetchTicket, requestTicket, takeReadyTicket, type Ticket } from "@/lib/session";
import { isStandard, type GameSettings } from "@/lib/settings";
import { setSettingsOpen, settingsWereSaved, useSettingsOpen } from "@/lib/settingsDialog";
import { digitsOnly, displaySeconds } from "@/lib/timer";
import { BestBadge } from "./BestBadge";
import { Button } from "@/components/ui/button";
import { EnterIcon } from "@/components/ui/icons";
import { Kbd } from "@/components/ui/kbd";
import { FinalScore, ResultsDetails, ResultsMode } from "./Results";
import { HideToggle } from "./HideToggle";
import { ShareButton } from "./ShareButton";
import { StartDetails, StartHeading, StartMode } from "./StartScreen";

type SaveState = SaveOutcome | { state: "saving" } | { state: "local" } | { state: "empty" };

// Everything the screen shows. The live game (engine, clock) lives in refs and
// this snapshot only changes when something visible changes: a correct answer,
// a new second on the timer, or a phase change. Keystrokes do not re-render.
//
// "ready" is the page as it opens: nothing runs until Start is pressed (or Enter). It is seen
// once per visit; after that, restarting and playing again start a game at once.
// "starting" is the short wait for the server's seed before the clock runs.
type View = {
  phase: "ready" | "starting" | "playing" | "finished";
  display: string;
  index: number;
  score: number;
  seconds: number;
  problems: SolvedProblem[];
  settings: GameSettings;
  startId: string | null;
  save: SaveState;
};

function startingView(settings: GameSettings): View {
  return {
    phase: "starting",
    display: "",
    index: 0,
    score: 0,
    seconds: settings.duration,
    problems: [],
    settings,
    startId: null,
    save: { state: "saving" },
  };
}

function readyView(settings: GameSettings): View {
  return { ...startingView(settings), phase: "ready" };
}

function SaveStatus({ save }: { save: SaveState }) {
  switch (save.state) {
    case "saving":
      return <span>Saving…</span>;
    case "saved":
      return save.result.is_pb ? (
        <BestBadge>New PR</BestBadge>
      ) : (
        <span data-testid="saved">
          Saved{save.result.previous_best != null && <> · best <span className="nums">{save.result.previous_best}</span></>}
        </span>
      );
    case "guest":
      return (
        <span data-testid="guest-prompt">
          <Link href="/sign-up" className="text-accent-ink underline-offset-2 hover:underline">
            Sign up to save this score
          </Link>{" "}
          <span className="text-muted">(or </span>
          <Link href="/sign-in" className="text-accent-ink underline-offset-2 hover:underline">
            sign in
          </Link>
          <span className="text-muted">) within 30 minutes</span>
        </span>
      );
    case "queued":
      return <span>Can&apos;t reach the server. Retrying for the next 30 seconds…</span>;
    case "local":
      return <span>Played offline, so this game wasn&apos;t saved</span>;
    case "empty":
      return <span data-testid="not-attempted">Game not attempted</span>;
    case "rejected":
      return <span className="text-danger">Not saved: {save.message}</span>;
  }
}

export function Game() {
  const settings = useSettings();
  const settingsOpen = useSettingsOpen();
  const classic = useClassic();
  const hideScore = useHideScore();
  const hideTimer = useHideTimer();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>(() => readyView(settings));
  const engineRef = useRef<GameEngine | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const restartRef = useRef<HTMLButtonElement>(null);
  /** The top bar, whose two switches (hide the score, hide the clock) may hold focus during a game. */
  const barRef = useRef<HTMLDivElement>(null);
  const playAgainRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef(0);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Each start gets a number, so a ticket that arrives after a restart (or after leaving the page) is ignored.
  const attemptRef = useRef(0);
  // Whether the results are up. A ref, because the settings window can open before the render that shows them.
  const finishedRef = useRef(false);
  // Whether the page is still waiting for Start: no game has been asked for yet.
  const readyRef = useRef(true);
  // Set while the settings window is open: whether it cut a game short.
  const beforeSettingsRef = useRef<{ playing: boolean } | null>(null);

  function stopClock() {
    cancelAnimationFrame(frameRef.current);
    clearTimeout(endTimerRef.current);
  }

  async function save(startId: string, problems: SolvedProblem[]) {
    const outcome = await submitFinish({ start_id: startId, problems });
    setView((v) => (v.startId === startId && v.phase === "finished" ? { ...v, save: outcome } : v));
    if (outcome.state === "saved") void queryClient.invalidateQueries();
  }

  function finish(engine: GameEngine, ticket: Ticket) {
    if (engineRef.current !== engine) return;
    stopClock();
    engineRef.current = null;
    finishedRef.current = true;
    // A game nobody answered (the page was left open) is treated as abandoned: nothing is sent or saved.
    const unanswered = engine.solved.length === 0;
    setView((v) => ({
      ...v,
      phase: "finished",
      seconds: 0,
      score: engine.score,
      problems: engine.solved,
      save: unanswered ? { state: "empty" } : ticket.startId ? { state: "saving" } : { state: "local" },
    }));
    if (ticket.startId && !unanswered) void save(ticket.startId, engine.solved);
    prefetchTicket(readSettings()); // read directly, as in `start`
  }

  function play(ticket: Ticket): View {
    const engine = new GameEngine(ticket.seed, ticket.settings, performance.now());
    engineRef.current = engine;
    let shown = ticket.settings.duration;

    // The display follows the clock; the timeout guarantees the game ends on
    // time even if the tab is in the background and frames are paused.
    const tick = () => {
      const remaining = engine.remaining(performance.now());
      if (remaining <= 0) return finish(engine, ticket);
      const seconds = displaySeconds(remaining);
      if (seconds !== shown) {
        shown = seconds;
        setView((v) => ({ ...v, seconds }));
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    endTimerRef.current = setTimeout(() => finish(engine, ticket), engine.durationMs);

    return {
      ...startingView(ticket.settings),
      phase: "playing",
      display: engine.current.display,
      startId: ticket.startId,
    };
  }

  /** Starts a new game now: from Start, from "Play again", or as a restart in the middle of one. */
  async function start() {
    const attempt = ++attemptRef.current;
    stopClock();
    engineRef.current = null; // a game in progress is simply dropped, never saved
    finishedRef.current = false;
    readyRef.current = false;

    // Read the stored choice directly: on first load the rendered value can still be the default.
    const next = readSettings();
    const ready = takeReadyTicket(next);
    const nextView = ready ? play(ready) : startingView(next);
    if (inputRef.current) {
      inputRef.current.value = "";
      setView(nextView);
    } else {
      // Coming from Start or the results: render the input inside the key press or tap,
      // so it can take focus at once (and mobile keyboards open).
      flushSync(() => setView(nextView));
    }
    inputRef.current?.focus();
    if (ready) return;

    // No fresh ticket on hand: ask for one now. The clock starts when it arrives.
    const ticket = await requestTicket(next);
    if (attemptRef.current !== attempt) return; // restarted, or left the page, while waiting
    setView(play(ticket));
  }

  function onInput(event: React.FormEvent<HTMLInputElement>) {
    const el = event.currentTarget;
    const digits = digitsOnly(el.value);
    if (digits !== el.value) el.value = digits;
    const engine = engineRef.current;
    if (!engine) {
      el.value = "";
      return;
    }
    if (engine.submit(digits, performance.now())) {
      el.value = "";
      setView((v) => ({ ...v, display: engine.current.display, index: engine.score, score: engine.score }));
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (settingsOpen) return; // Escape and Enter belong to the settings window
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // Before the first game there is nothing to restart: only Enter (or Start) begins it.
    const restart = event.key === "Escape" && view.phase !== "ready";
    const waiting = view.phase === "ready" || view.phase === "finished";
    const begin = event.key === "Enter" && waiting && !isOtherControl(event.target);
    if (restart || begin) {
      event.preventDefault();
      void start();
    }
  });

  /** Stops the game in progress without saving it: on leaving the page, or when the settings window opens. */
  const dropGame = useEffectEvent(() => {
    attemptRef.current++; // a ticket still on its way must not start a game now
    stopClock();
    engineRef.current = null;
  });

  /** Leaving the page. It stays mounted, hidden (Cache Components), so a game cut short must not
   *  be what is found on coming back: that visit begins at Start again. Results stay as they were. */
  const leave = useEffectEvent(() => {
    dropGame();
    if (finishedRef.current) return;
    readyRef.current = true;
    setView(readyView(readSettings()));
  });

  // A game cannot go on behind the settings window, so opening it drops the one in progress
  // (like a restart, it leaves no trace). Closing it starts a new game if one was dropped, and
  // Save always does, so the answer field has focus again; cancelled from the results, the results stay.
  // Before the first game none of that applies: the page goes on waiting for Start, saved or not.
  const settingsOpened = useEffectEvent(() => {
    const playing = !finishedRef.current && !readyRef.current;
    if (playing) dropGame();
    beforeSettingsRef.current = { playing };
  });
  const settingsClosed = useEffectEvent(() => {
    const before = beforeSettingsRef.current;
    beforeSettingsRef.current = null;
    // Not from inside this effect: `start` may need to render at once, which React refuses here.
    if (!before) return;
    if (before.playing || (settingsWereSaved() && !readyRef.current)) {
      queueMicrotask(() => void start());
    } else {
      // The results (or Start) stay. Base UI's dialog hands focus back to the settings button
      // (when focus was still inside the window as it closed); return it to "Play again" or
      // Start, so Enter still plays.
      queueMicrotask(() => (playAgainRef.current ?? startRef.current)?.focus());
    }
  });
  useEffect(() => {
    if (settingsOpen) settingsOpened();
    else settingsClosed();
  }, [settingsOpen]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // A queued save that goes through (or is refused) later updates the results on screen.
  useEffect(
    () =>
      onLateEvent(({ startId, outcome }) =>
        setView((v) => (v.startId === startId && v.phase === "finished" ? { ...v, save: outcome } : v)),
      ),
    [],
  );

  // Opening the page starts nothing: it waits for Start. A seed is fetched meanwhile, so a
  // start within its 20 seconds is instant.
  useEffect(() => {
    prefetchTicket(readSettings());
  }, []);

  useEffect(() => {
    // Hook for the end-to-end test, which cannot do arithmetic at human speed.
    if (process.env.NEXT_PUBLIC_E2E === "1") {
      (window as unknown as Record<string, unknown>).__zetamaxx = {
        answer: () => (engineRef.current ? String(engineRef.current.current.answer) : null),
      };
    }
    return () => leave();
  }, []);

  // Tell the page that this is the game's screen, so the footer stays out of sight
  // (globals.css). Opened directly, a script in <head> has already said so (app/layout.tsx).
  useEffect(() => {
    document.documentElement.dataset.game = "";
    return () => {
      delete document.documentElement.dataset.game;
    };
  }, []);

  // Classic mode: tell the page, so the header can step aside (globals.css).
  useEffect(() => {
    if (!classic) return;
    document.documentElement.dataset.classic = "";
    return () => {
      delete document.documentElement.dataset.classic;
    };
  }, [classic]);

  const ready = view.phase === "ready";
  const active = view.phase === "starting" || view.phase === "playing";
  // Before the clock runs, the kind of game and its length follow the saved settings.
  const upcoming = ready || view.phase === "starting";
  const mode = isStandard(upcoming ? settings : view.settings) ? "Ranked" : "Custom";
  const seconds = ready ? settings.duration : view.seconds;

  /** The answer field. The same field in both layouts; only its look differs. */
  const answerInput = (className: string) => (
    <input
      ref={inputRef}
      onInput={onInput}
      onBlur={(event) => {
        // Keep typing focus unless the player tabbed to Restart or to a switch in the top bar.
        // Not in classic mode: there a click outside the field takes focus away, as in a plain
        // web page, and a click on it gives it back.
        if (classic) return;
        const other = event.relatedTarget;
        const elsewhere = other === restartRef.current || (other instanceof Node && barRef.current?.contains(other));
        if (!elsewhere && engineRef.current) {
          requestAnimationFrame(() => engineRef.current && inputRef.current?.focus());
        }
      }}
      autoFocus
      // A search field, because password managers (iCloud Passwords) can take a lone numeric text
      // field for a sign-in, whatever autoComplete says. The role keeps it an ordinary field to
      // screen readers, and globals.css takes off the browser's search styling.
      type="search"
      role="textbox"
      name="answer-search"
      data-answer
      data-1p-ignore
      data-lpignore="true"
      data-bwignore
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      aria-label="Answer"
      data-testid="answer"
      className={className}
    />
  );
  /** A press on a switch in the top bar. Typing focus then goes back to the answer field: a
   *  press from the keyboard had taken it to the switch. */
  const hideToggled = (save: (on: boolean) => void, on: boolean) => {
    save(on);
    if (engineRef.current) inputRef.current?.focus();
  };
  // The finished game's id once it is saved (a guest's is, when they sign in): it has a page of its own.
  const savedId = view.save.state === "saved" ? view.save.result.game?.id : undefined;
  const restartButton = (
    // A quiet line of text, not a box: the ghost button without its height, weight or border.
    <Button
      ref={restartRef}
      variant="ghost"
      size="sm"
      onClick={() => void start()}
      aria-keyshortcuts="Escape"
      className="mt-8 h-auto rounded border-0 px-2 py-1 text-xs font-normal"
    >
      Restart <Kbd>Esc</Kbd>
    </Button>
  );
  // Waiting for the server's seed: a placeholder the size of a problem, so nothing jumps.
  // Its colour is passed in: classic mode's grey band needs a darker one than the page does.
  const problemSkeleton = (look: string) => (
    <span
      aria-hidden="true"
      data-testid="problem-skeleton"
      className={`inline-block h-[0.8em] w-[4.2em] animate-pulse align-middle ${look}`}
    />
  );

  // Classic mode: the clock and the score in the top corners, and one band across the page. During
  // a game the band holds the problem and a boxed answer field on a single line; afterwards it
  // holds the score and two links, and nothing else (no save status, share button or answers).
  //
  // Both screens follow the owner's mockups, tuned by eye afterwards, which is why they have their
  // own font, colours and sizes (the `classic` values in globals.css) instead of the app's: plain
  // black Helvetica on white, 17px labels 16px from the edges, and a band whose top is 29% of the
  // way down the window (the top row is 56px tall). The mockups show nothing else, so there is no
  // Restart button (Escape still restarts) and the kind of game is there for screen readers only.
  if (classic) {
    const link = "cursor-pointer text-classic-link underline";
    return (
      <div className="flex w-full flex-1 flex-col bg-white font-classic text-black">
        <div className="flex justify-between p-4 text-[17px] leading-6">
          <span data-testid="timer">Seconds left: {seconds}</span>
          <span>
            <span className="sr-only" data-testid="mode">
              {mode}
            </span>
            <span aria-live="polite" data-testid="score">
              Score: {view.score}
            </span>
          </span>
        </div>
        {ready ? (
          // Before the first game: the end screen's band, with Start where the score will be and
          // the game it starts on the line under it. Enter starts too.
          <section
            aria-label="New game"
            className="mt-[calc(29vh-56px)] shrink-0 bg-classic-band pb-[14px] pt-[24px] text-center"
          >
            <p className="text-[26px] leading-none sm:text-[36px]">
              <button
                ref={startRef}
                type="button"
                autoFocus
                onClick={() => void start()}
                aria-keyshortcuts="Enter"
                data-testid="start"
                className={link}
              >
                Start
              </button>
            </p>
            <p className="mt-[11px] text-[14px] leading-none">
              {settings.duration} seconds, {mode.toLowerCase()}. Press Enter to start
              {" "}
              or{" "}
              <button type="button" onClick={() => setSettingsOpen(true)} className={link}>
                change settings
              </button>
              .
            </p>
          </section>
        ) : active ? (
          <div className="mt-[calc(29vh-56px)] flex h-[72px] shrink-0 items-center justify-center bg-classic-band">
            {/* `whitespace-pre` keeps the space after "=": that one space is the gap before the field. */}
            <p className="relative top-[0.5px] whitespace-pre text-[26px] leading-none sm:text-[36px]" data-testid="problem">
              {view.phase === "starting" ? problemSkeleton("rounded-[3px] bg-black/20") : view.display}
              {" = "}
            </p>
            {/* The blue edge shows while the field has focus. It is drawn, not left to the browser's
                focus ring, so it looks the same in every browser. Without focus the field has a thin
                grey border, and one more pixel of padding so the digits do not move. */}
            {answerInput(
              "h-[44px] w-[120px] rounded-[3px] border border-muted bg-white px-[5px] text-[26px] leading-none outline-none focus:border-2 focus:border-classic-ring focus:px-1 focus:shadow-[0_0_0_1px_#fff] focus-visible:outline-none sm:h-[48px] sm:w-[184px] sm:text-[36px]",
            )}
          </div>
        ) : (
          // The band starts where the game's band did. Enter still plays again (the key handler above).
          <section
            aria-label="Results"
            className="mt-[calc(29vh-56px)] shrink-0 bg-classic-band pb-[14px] pt-[24px] text-center"
          >
            <p className="text-[26px] leading-none sm:text-[36px]" data-testid="final-score">
              Score: {view.score}
            </p>
            <p className="mt-[11px] text-[14px] leading-none">
              <button
                ref={playAgainRef}
                type="button"
                onClick={() => void start()}
                aria-keyshortcuts="Enter"
                data-testid="play-again"
                className={link}
              >
                Try again
              </button>{" "}
              or{" "}
              <button type="button" onClick={() => setSettingsOpen(true)} className={link}>
                change settings
              </button>
              .
            </p>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="relative mx-auto flex w-full max-w-content flex-1 flex-col px-4">
      <div ref={barRef} className="nums flex justify-between pt-4 text-sm text-muted">
        <span className="flex gap-2">
          {/* Which kind of game this is: always there, before, during and after it. Before a game
              starts it follows the saved settings. Outside the live region, so it is not read out
              with every point. First, so it stays put as the score beside it grows or is hidden. */}
          <span data-testid="mode">{mode}</span>
          <span aria-hidden="true">·</span>
          <HideToggle name="score" hidden={hideScore} onToggle={() => hideToggled(saveHideScore, !hideScore)}>
            <span aria-live="polite" data-testid="score">
              {hideScore ? "Hidden" : `Score ${view.score}`}
            </span>
          </HideToggle>
        </span>
        <HideToggle name="timer" hidden={hideTimer} onToggle={() => hideToggled(saveHideTimer, !hideTimer)} end>
          <span aria-label={hideTimer ? undefined : "Seconds left"} data-testid="timer">
            {hideTimer ? "Hidden" : seconds}
          </span>
        </HideToggle>
      </div>

      {/* The Start screen's heading, the problem and the final score share one line, a fixed share of
          the way down the screen, so each appears exactly where the one before it was. Everything else hangs above or below that
          line; both of those areas have a fixed share of the room, and what is in them never moves
          the line. The area above is never shorter than its share of the window (`.game-above` in
          globals.css), so when what is below does not fit (a phone's Start screen or results) that
          area grows and the page scrolls, with the line where it was. It must never run on under
          the footer, so no `min-h-0` on it. */}
      <section className="flex flex-1 flex-col items-center pt-8" aria-label={view.phase === "finished" ? "Results" : undefined}>
        <div className="game-above flex flex-[1.4] basis-0 flex-col justify-end pb-2">
          {ready && <StartMode settings={settings} />}
          {view.phase === "finished" && (
            <div className="fade-in">
              <ResultsMode settings={view.settings} />
            </div>
          )}
        </div>

        <div className="flex h-(--game-line) shrink-0 items-center justify-center">
          {ready ? (
            <StartHeading settings={settings} />
          ) : active ? (
            <p
              key={view.index}
              className={`nums text-[40px] font-medium leading-tight sm:text-[64px] ${view.index > 0 ? "correct-flash" : ""}`}
              data-testid="problem"
            >
              {view.phase === "starting" ? problemSkeleton("rounded-lg bg-border/60") : view.display}
            </p>
          ) : (
            <FinalScore score={view.score} attempted={view.save.state !== "empty"} />
          )}
        </div>

        <div className="flex w-full flex-[5] basis-0 flex-col items-center">
          {ready ? (
            <div className="w-full max-w-xl pb-10 pt-2">
              <StartDetails
                settings={settings}
                actions={
                  <>
                    <Button ref={startRef} variant="primary" autoFocus onClick={() => void start()} aria-keyshortcuts="Enter" data-testid="start">
                      Start <EnterIcon />
                    </Button>
                    <Button onClick={() => setSettingsOpen(true)}>Change settings</Button>
                  </>
                }
              />
            </div>
          ) : active ? (
            <div className="flex flex-col items-center gap-4 pt-4">
              {answerInput(
                "nums w-56 border-b border-border bg-transparent pb-1 text-center text-[40px] font-medium leading-tight outline-none focus:border-text focus-visible:outline-none sm:w-72 sm:text-[64px]",
              )}
              {restartButton}
            </div>
          ) : (
            <div className="fade-in w-full max-w-xl pb-10 pt-2">
              <ResultsDetails
                problems={view.problems}
                status={<SaveStatus save={view.save} />}
                gameId={savedId}
                actions={
                  <>
                    <Button ref={playAgainRef} variant="primary" autoFocus onClick={() => void start()} aria-keyshortcuts="Enter" data-testid="play-again">
                      Play again <EnterIcon />
                    </Button>
                    {/* Nothing to share when the game was not attempted. */}
                    {view.save.state !== "empty" && (
                      <ShareButton
                        score={view.score}
                        settings={view.settings}
                        isPr={view.save.state === "saved" && view.save.result.is_pb}
                        // The game's own page once it has one; a game that was not saved shares the site.
                        path={savedId && `/results/${savedId}`}
                      />
                    )}
                  </>
                }
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
