"use client";

import { useLayoutEffect, type ReactNode } from "react";

/** What lies between the heading and the button on a 1v1's pages before the game. From `sm` up it
 *  takes the same room on each of them, whatever is in it, so the button under it is in one place
 *  from making the challenge to starting the game. It is as tall as the tallest, the lobby with all four operations. */
export const ACTION_BODY = "sm:min-h-108";

/** The one button of a 1v1's pages before the game ("Create challenge link", "Copy link",
 *  "Accept challenge", "Start the game"), in the same place on all of them, so the next press is
 *  where the last one was. On a phone it is a bar held at the foot of the window; from `sm` up
 *  it follows the page's content, which has one height (`ACTION_BODY`). */
export function ActionBar({ children, note }: { children: ReactNode; /** A line about the button: over it on a phone, so that it does not move, else under it. */ note?: ReactNode }) {
  // Keeps the footer clear of the bar ("The bar on a 1v1's pages" in globals.css).
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.actionBar = "";
    return () => {
      delete root.dataset.actionBar;
    };
  }, []);
  return (
    <div className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-10 max-sm:border-t max-sm:border-border max-sm:bg-bg max-sm:px-6 max-sm:py-3 sm:mt-8">
      <div className="mx-auto flex max-w-md flex-col gap-3">
        {children}
        {note && <div className="text-sm max-sm:order-first">{note}</div>}
      </div>
    </div>
  );
}
