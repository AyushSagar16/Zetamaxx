"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useSettingsOpen } from "@/lib/settingsDialog";
import { digitsOnly } from "@/lib/timer";
import type { TrainingEngine } from "@/lib/training";
import { cn } from "@/lib/utils";

/** Training while it is played. The screen is the ordinary game's (components/Game.tsx) with no
 *  clock: it goes on until Escape, or the button for it. An answer is not timed if the player looked away
 *  from its problem, to another tab or the settings window. */
export function TrainingSession({ engine, onFinish }: { engine: TrainingEngine; onFinish: () => void }) {
  const settingsOpen = useSettingsOpen();
  const [view, setView] = useState({ display: engine.current.display, solved: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const finishRef = useRef<HTMLButtonElement>(null);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (settingsOpen || event.key !== "Escape" || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    onFinish();
  });
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onKeyDown(event);
    const hidden = () => document.hidden && engine.interrupt();
    window.addEventListener("keydown", keydown);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", keydown);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [engine]);

  // While the settings window is up it has the focus; afterwards the answer field has it again.
  useEffect(() => {
    if (settingsOpen) engine.interrupt();
    else queueMicrotask(() => inputRef.current?.focus());
  }, [settingsOpen, engine]);

  // As on the ordinary game's page, the footer stays out of sight (globals.css).
  useEffect(() => {
    document.documentElement.dataset.game = "";
    return () => {
      delete document.documentElement.dataset.game;
    };
  }, []);

  function onInput(event: React.FormEvent<HTMLInputElement>) {
    const el = event.currentTarget;
    const digits = digitsOnly(el.value);
    if (digits !== el.value) el.value = digits;
    if (engine.submit(digits, performance.now())) {
      el.value = "";
      setView({ display: engine.current.display, solved: engine.solved.length });
    }
  }

  return (
    <main className="relative mx-auto flex w-full max-w-content flex-1 flex-col px-4">
      <p className="nums flex gap-2 pt-4 text-sm text-muted">
        <span>Training</span>
        <span aria-hidden="true">·</span>
        <span aria-live="polite" data-testid="solved">
          Solved {view.solved}
        </span>
      </p>

      {/* The problem's line sits where the ordinary game has it. */}
      <section className="flex flex-1 flex-col items-center pt-8" aria-label="Training">
        <div className="min-h-0 flex-[1.4] basis-0 pb-2" />
        <div className="flex h-16 shrink-0 items-center justify-center sm:h-20">
          <p
            key={view.solved}
            className={cn("nums text-[40px] font-medium leading-tight sm:text-[64px]", view.solved > 0 && "correct-flash")}
            data-testid="problem"
          >
            {view.display}
          </p>
        </div>
        <div className="flex min-h-0 w-full flex-[5] basis-0 flex-col items-center gap-4 pt-4">
          <input
            ref={inputRef}
            onInput={onInput}
            onBlur={(event) => {
              // Keep typing focus, unless something else has it: Finish, or a field in a window over the page.
              if (settingsOpen || event.relatedTarget === finishRef.current) return;
              requestAnimationFrame(() => {
                if (document.activeElement === document.body) inputRef.current?.focus();
              });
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
          <Button
            ref={finishRef}
            variant="ghost"
            size="sm"
            onClick={onFinish}
            aria-keyshortcuts="Escape"
            className="mt-8 h-auto rounded border-0 px-2 py-1 text-xs font-normal"
            data-testid="finish"
          >
            Finish <Kbd>Esc</Kbd>
          </Button>
        </div>
      </section>
    </main>
  );
}
