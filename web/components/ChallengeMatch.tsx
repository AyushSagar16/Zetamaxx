"use client";

import { useEffect, useRef, useState } from "react";
import { HideToggle } from "@/components/HideToggle";
import { ordinal, playerName, race, standing, type Standing } from "@/lib/challenge";
import { GameEngine, type SolvedProblem } from "@/lib/engine";
import { saveHideScore, saveHideTimer, useHideScore, useHideTimer } from "@/lib/prefs";
import type { GameSettings } from "@/lib/settings";
import { useSettingsOpen } from "@/lib/settingsDialog";
import { digitsOnly, displaySeconds } from "@/lib/timer";
import type { ChallengePlayer } from "@/lib/types";
import { cn } from "@/lib/utils";

// Each is drawn on a 12-unit square so that it looks level with the words beside it, which are mostly
// small letters: their middle is a little below that of the capitals and figures. A triangle's weight is
// towards its base, so the one pointing down sits lower in the square and the one pointing up does not.
const STANDINGS: Record<Standing, { label: string; colour: string; shape: string }> = {
  ahead: { label: "You're ahead", colour: "text-ahead", shape: "M6 2 11 10H1Z" },
  even: { label: "About even", colour: "text-even", shape: "M6 2.6a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" },
  behind: { label: "You're behind", colour: "text-danger", shape: "M6 11.2 1 3.2h10Z" },
};

/** How the player is doing: green and up when ahead, a yellow dot when about even, red and down
 *  when behind. The shape says it too, for anyone who cannot tell the colours apart. */
function StandingMark({ mine, theirs }: { mine: number; theirs: number }) {
  const { label, colour, shape } = STANDINGS[standing(mine, theirs)];
  return (
    // Pulled 1px to the left: a figure leaves more empty room beside it than a letter does.
    <span title={label} className={cn("-ml-px flex shrink-0 transition-colors duration-150", colour)} data-testid="standing">
      <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" aria-hidden="true">
        <path d={shape} />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** The countdown is 3, 2, 1. The server allows a second more (COUNTDOWN in challenges.py), in which the
 *  other browser hears of the start; until the 3 there is only "Get ready". */
const COUNT_FROM = 3;

type Props = {
  seed: number;
  settings: GameSettings;
  /** When the clock starts, as a `performance.now()` reading; before it, the countdown shows. */
  startAt: number;
  /** How far this player had got. More than 0 when the page was reloaded or left during the game. */
  savedScore: number;
  /** Everyone else in this game, with their scores as the server last had them. */
  others: ChallengePlayer[];
  onScore: (score: number) => void;
  /** `problems` are those solved on this page: after a reload, only the ones since. */
  onFinish: (score: number, problems: SolvedProblem[]) => void;
};

/** A Versus game while it is played, from the countdown to the last second. The screen is the ordinary
 *  game's (components/Game.tsx) with, beside the player's own score, how they are doing: a mark against the best of the others, then
 *  their place among many, or the one opponent's name and score. It cannot be restarted,
 *  and the clock does not stop for a page that is left or reloaded: coming back carries on. */
export function ChallengeMatch({ seed, settings: latest, startAt, savedScore, others, onScore, onFinish }: Props) {
  // Every answer from the server brings an equal copy; the first is kept, so nothing starts over.
  const [settings] = useState(latest);
  const settingsOpen = useSettingsOpen();
  const hideScore = useHideScore();
  const hideTimer = useHideTimer();
  const [view, setView] = useState({ display: "", score: savedScore });
  // What the clock says: the seconds left, and during the countdown the seconds until it starts.
  const [clock, setClock] = useState({ seconds: settings.duration, countdown: 0 });
  const engineRef = useRef<GameEngine | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const first = useRef({ savedScore, onScore, onFinish });
  useEffect(() => {
    first.current.onFinish = onFinish;
  }, [onFinish]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const now = performance.now();
      const countdown = Math.max(0, Math.ceil((startAt - now) / 1000));
      if (countdown === 0 && !engineRef.current) {
        const engine = new GameEngine(seed, settings, startAt);
        // Back on the problem the player had reached, when the page was reloaded.
        for (let i = 0; i < first.current.savedScore; i++) engine.submit(String(engine.current.answer), now);
        engineRef.current = engine;
        setView({ display: engine.current.display, score: engine.score });
        if (engine.score > 0) first.current.onScore(engine.score); // the server may not have had all of it
      }
      const seconds = countdown > 0 ? settings.duration : displaySeconds(engineRef.current?.remaining(now) ?? 0);
      setClock((shown) => (shown.seconds === seconds && shown.countdown === countdown ? shown : { seconds, countdown }));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A timeout, not the frames, ends the game: they pause while the tab is out of sight.
    const end = setTimeout(
      // Reloaded right at the end, the game may be over before it was set up again here.
      () => first.current.onFinish(Math.max(engineRef.current?.score ?? 0, first.current.savedScore), engineRef.current?.solved.slice(first.current.savedScore) ?? []),
      startAt + settings.duration * 1000 - performance.now(),
    );
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(end);
    };
  }, [seed, settings, startAt]);

  // As on the ordinary game's page, the footer stays out of sight (globals.css).
  useEffect(() => {
    document.documentElement.dataset.game = "";
    return () => {
      delete document.documentElement.dataset.game;
    };
  }, []);

  // The settings window (for the player's own games) can be opened over this one, whose clock runs
  // on. While it is up it has the focus; afterwards the answer field has it again.
  useEffect(() => {
    if (!settingsOpen) queueMicrotask(() => inputRef.current?.focus());
  }, [settingsOpen]);

  function onInput(event: React.FormEvent<HTMLInputElement>) {
    const el = event.currentTarget;
    const digits = digitsOnly(el.value);
    if (digits !== el.value) el.value = digits;
    const engine = engineRef.current;
    if (!engine) {
      el.value = ""; // still counting down
      return;
    }
    if (engine.submit(digits, performance.now())) {
      el.value = "";
      setView({ display: engine.current.display, score: engine.score });
      onScore(engine.score);
    }
  }

  const toggled = (save: (on: boolean) => void, on: boolean) => {
    save(on);
    inputRef.current?.focus();
  };

  const counting = clock.countdown > 0 || !view.display;
  const { place, of, rival } = race(view.score, others);
  return (
    <main className="relative mx-auto flex w-full max-w-content flex-1 flex-col px-4">
      <div ref={barRef} className="nums flex justify-between gap-4 pt-4 text-sm text-muted">
        {/* On one line: where there is no room, it is the other player's name that is cut short. */}
        <span className="flex min-w-0 gap-2 whitespace-nowrap">
          <span data-testid="mode">Versus</span>
          <span aria-hidden="true">·</span>
          <HideToggle name="scores" hidden={hideScore} onToggle={() => toggled(saveHideScore, !hideScore)}>
            <span aria-live="polite" data-testid="score">
              {hideScore ? "Hidden" : `Score ${view.score}`}
            </span>
          </HideToggle>
          {/* The mark stands for the dot after the player's own score: how they are doing against the best of
              the others. After it, among many, only their place; against one opponent, that player's name and
              score ("Opponent" without an account: "Player 2 5" reads as two figures). Hiding the score hides
              the opponent's as well; the mark and the place stay. */}
          {rival && (
            <span className="flex min-w-0 items-center gap-2" data-testid="opponent">
              <StandingMark mine={view.score} theirs={rival.score} />
              {of > 2 ? (
                <span data-testid="place">
                  {ordinal(place)} <span className="max-[360px]:hidden">of {of}</span>
                </span>
              ) : (
                <>
                  <span className="max-w-40 truncate">{rival.user ? playerName(rival) : "Opponent"}</span>
                  {!hideScore && <span className="min-w-[2ch]">{rival.score}</span>}
                </>
              )}
            </span>
          )}
        </span>
        <HideToggle name="timer" hidden={hideTimer} onToggle={() => toggled(saveHideTimer, !hideTimer)} end>
          <span aria-label={hideTimer ? undefined : "Seconds left"} data-testid="timer">
            {hideTimer ? "Hidden" : clock.seconds}
          </span>
        </HideToggle>
      </div>

      {/* The problem's line sits where the ordinary game has it. */}
      <section className="flex flex-1 flex-col items-center pt-8">
        <div className="flex min-h-0 flex-[1.4] basis-0 flex-col justify-end pb-2">
          {counting && <p className="text-sm text-muted">Get ready</p>}
        </div>
        <div className="flex h-16 shrink-0 items-center justify-center sm:h-20">
          {counting ? (
            <p key={clock.countdown} role="timer" className="label-in nums text-[40px] font-medium leading-tight text-accent-ink sm:text-[64px]" data-testid="countdown">
              {clock.countdown <= COUNT_FROM && clock.countdown > 0 ? clock.countdown : ""}
            </p>
          ) : (
            <p
              key={view.score}
              className={cn("nums text-[40px] font-medium leading-tight sm:text-[64px]", view.score > 0 && "correct-flash")}
              data-testid="problem"
            >
              {view.display}
            </p>
          )}
        </div>
        <div className="flex min-h-0 w-full flex-[5] basis-0 flex-col items-center gap-4 pt-4">
          <input
            ref={inputRef}
            onInput={onInput}
            onBlur={(event) => {
              // Keep typing focus unless the player tabbed to a switch in the top bar.
              const other = event.relatedTarget;
              if (settingsOpen || (other instanceof Node && barRef.current?.contains(other))) return;
              requestAnimationFrame(() => inputRef.current?.focus());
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
            className="nums w-56 border-b border-border bg-transparent pb-1 text-center text-[40px] font-medium leading-tight outline-none focus:border-text focus-visible:outline-none sm:w-72 sm:text-[64px]"
          />
          {/* A phone opens its keyboard only for a tap, and this screen arrives without one. */}
          {counting && <p className="hidden text-sm text-muted pointer-coarse:block">Tap the line to open your keyboard</p>}
        </div>
      </section>
    </main>
  );
}
