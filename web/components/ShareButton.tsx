"use client";

import { useEffect, useRef, useState } from "react";
import { shareText, type SharedGame } from "@/lib/share";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

function Icon({ copied }: { copied: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="opacity-70"
    >
      {copied ? (
        <path d="M3.5 8.5l3 3 6-7" className="tick-draw" />
      ) : (
        <>
          <path d="M8 10V2.5" />
          <path d="M5 5l3-2.5L11 5" />
          <path d="M3.5 8.5v3a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5v-3" />
        </>
      )}
    </svg>
  );
}

/** Copies the score and a link, then says so for two seconds. The link is to the site, or to the
 *  page on it named by `path` (a saved game's own). */
export function ShareButton({ path = "", className, ...shared }: SharedGame & { path?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  // The label eases in each time it changes, but not when the button first appears.
  const [changed, setChanged] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function share() {
    let next: "copied" | "failed" = "copied";
    try {
      await navigator.clipboard.writeText(shareText(shared, window.location.origin + path));
    } catch {
      next = "failed";
    }
    setState(next);
    setChanged(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2000);
  }

  return (
    <Button
      onClick={() => void share()}
      // A mouse click leaves the focus on "Play again", so Enter still starts the next game.
      onMouseDown={(event) => event.preventDefault()}
      // A fixed width, so the buttons beside it stay put when the label changes.
      className={cn("w-28", className)}
      data-testid="share"
    >
      <span aria-live="polite" className="inline-flex">
        <span key={state} className={cn("inline-flex items-center gap-2", changed && "label-in")}>
          {state === "copied" ? "Copied" : state === "failed" ? "Can't copy" : "Share"}
          {state !== "failed" && <Icon copied={state === "copied"} />}
        </span>
      </span>
    </Button>
  );
}
