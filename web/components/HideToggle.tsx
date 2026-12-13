"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** An eye, struck through when what it stands beside is hidden. The stroke under the line is the page's
 *  colour, so the line reads as cutting the eye. */
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
      {off && (
        <>
          <path d="M3 13 13 3" stroke="var(--bg)" strokeWidth="4" />
          <path d="M3 13 13 3" />
        </>
      )}
    </svg>
  );
}

// The two sides of the words. Which one shows is its opacity, not the browser's hiding of an
// element's back (`backface-visibility`): Firefox draws the front's words through the other
// side, upside down. The switch is made at once, 20 ms into the turn, which is when it is
// edge-on: where `--ease` passes half-way over the turn's 150 ms.
const FACE = "col-start-1 row-start-1 transition-opacity duration-0 delay-[20ms] motion-reduce:transition-none";

/** A figure in the game's top bar (the score, the clock) that a press hides and another press
 *  shows again: an eye, then the figure, which is the children (the caller writes "Hidden" in
 *  its place when `hidden`, and remembers the choice). Under a pointer the words turn over to
 *  say what a press would do. Hidden stays hidden after the game too: the results give the
 *  score in the middle of the page.
 *
 *  `name` is what it is called in the button's label ("Hide score"); `end` is for a figure at
 *  the right of the bar, which is laid out the other way round: the eye at the bar's edge and
 *  the figure against it, so the two stay together though the words are wider than a number. */
export function HideToggle({ name, hidden, onToggle, end = false, children }: { name: string; hidden: boolean; onToggle: () => void; end?: boolean; children: ReactNode }) {
  // Just pressed, with the pointer still on it: the words stay on the figure's side, so the
  // press is seen to have done something. Turning over again waits for the pointer to leave
  // and return.
  const [pressed, setPressed] = useState(false);
  const turns = !pressed;
  return (
    <button
      type="button"
      aria-label={`${hidden ? "Show" : "Hide"} ${name}`}
      // The answer field keeps focus through a click, so typing (and a phone's keyboard) carries on.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        onToggle();
        setPressed(true);
      }}
      onPointerLeave={() => setPressed(false)}
      className={cn(
        "group -mx-1 -my-1 flex cursor-pointer items-center gap-1.5 rounded px-1 py-1 transition-colors duration-150 hover:text-text",
        end && "flex-row-reverse",
      )}
    >
      <EyeIcon off={hidden} />
      <span className="perspective-[12rem]">
        {/* Both sides share one cell, so it is as wide as the wider of them and nothing beside
            it moves as it turns. The far side is written upside down, to read the right way
            up once the cell has turned over. */}
        <span
          className={cn(
            "grid transition-transform duration-150 motion-reduce:transition-none",
            end ? "justify-items-end" : "justify-items-start",
            turns && "group-hover:rotate-x-180 group-focus-visible:rotate-x-180",
          )}
        >
          <span className={cn(FACE, turns && "group-hover:opacity-0 group-focus-visible:opacity-0")}>{children}</span>
          <span
            className={cn(FACE, "-scale-y-100 opacity-0", turns && "group-hover:opacity-100 group-focus-visible:opacity-100")}
            aria-hidden="true"
          >
            {hidden ? "Show" : "Hide"}
          </span>
        </span>
      </span>
    </button>
  );
}
