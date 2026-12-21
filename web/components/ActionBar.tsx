import type { ReactNode } from "react";

/** The one button of a Versus game's pages before the game ("Create challenge link", "Copy link",
 *  "Join game", "Start the game"): always the same 32px under the page's content, so it
 *  is close to where the last one was. On a phone it also stays in sight at the foot of the
 *  window until the page is scrolled to it; the lines behind it fade out, so it is plain that
 *  there are more. */
export function ActionBar({ children, note }: { children: ReactNode; /** A line about the button, under it. */ note?: ReactNode }) {
  return (
    <div className="pt-8 max-sm:pointer-events-none max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:bg-linear-to-t max-sm:from-bg max-sm:from-[calc(100%-2rem)] max-sm:to-transparent max-sm:pb-3 max-sm:*:pointer-events-auto">
      {children}
      {note && <div className="mt-3 text-sm">{note}</div>}
    </div>
  );
}
