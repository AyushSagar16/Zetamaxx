import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** What lies between the heading and the button on a 1v1's pages before the game. It takes the
 *  same room on each of them, whatever is in it, so the button under it is in one place from
 *  making the challenge to starting the game. It is as tall as the tallest: on a phone the
 *  settings, from `sm` up the lobby with all four operations. */
export const ACTION_BODY = "min-h-[28.625rem] sm:min-h-108";

/** The one button of a 1v1's pages before the game ("Create challenge link", "Copy link",
 *  "Accept challenge", "Start the game"), in the same place on all of them, so the next press is
 *  where the last one was. It follows the page's content, which has one height (`ACTION_BODY`).
 *  On a phone it also stays in sight at the foot of the window until the page is scrolled to
 *  its end, where the footer comes under it. */
export function ActionBar({ children, note }: { children: ReactNode; /** A line about the button: over it on a phone, in room kept for it, else under it. */ note?: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 max-sm:pointer-events-none max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:py-3 max-sm:*:pointer-events-auto sm:mt-8",
        // With nothing to say, the lines behind the empty room fade out instead of ending there, so it is plain that there are more.
        note ? "max-sm:bg-bg" : "max-sm:bg-linear-to-t max-sm:from-bg max-sm:from-60% max-sm:to-transparent",
      )}
    >
      {children}
      {note ? <div className="text-sm max-sm:order-first">{note}</div> : <div aria-hidden="true" className="order-first h-5 sm:hidden max-sm:pointer-events-none!" />}
    </div>
  );
}
