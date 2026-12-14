"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The card's own colour thinning out over one side: there is more that way. */
const FADE = "pointer-events-none absolute inset-y-0 w-12 from-surface to-transparent transition-opacity duration-150 motion-reduce:transition-none";

/** Something too wide for a narrow screen (a table, a chart of many days) scrolls sideways
 *  inside its card, never the page, and fades out towards whichever side is out of sight (as
 *  the games feed does towards its ends: a marker at each side, watched by an
 *  `IntersectionObserver`). `minWidth` is the least width of what is inside, in px; narrower
 *  than that, it scrolls. `fromEnd` opens it scrolled to its right-hand end, and returns it
 *  there whenever `minWidth` changes: for a chart, whose newest days are on the right. */
export function SideScroll({ minWidth, fromEnd = false, children }: { minWidth: number; fromEnd?: boolean; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLSpanElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const [inSight, setInSight] = useState({ start: true, end: true });
  useLayoutEffect(() => {
    if (fromEnd && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [fromEnd, minWidth]);
  useEffect(() => {
    if (!scroller.current || !start.current || !end.current) return;
    const observer = new IntersectionObserver(
      (entries) =>
        setInSight((seen) => {
          const next = { ...seen };
          for (const entry of entries) next[entry.target === start.current ? "start" : "end"] = entry.isIntersecting;
          return next;
        }),
      { root: scroller.current },
    );
    observer.observe(start.current);
    observer.observe(end.current);
    return () => observer.disconnect();
  }, []);
  return (
    // 8px into the card's padding on each side, which is how far a line's hover fill reaches.
    <div className="relative -mx-2">
      {/* A box that scrolls sideways cuts off what reaches past its top and bottom too, so it
          is 4px taller each way than what is in it (and drawn back by as much): room for the
          focus ring of a control at its edge. */}
      <div ref={scroller} className="-my-1 overflow-x-auto px-2 py-1">
        <div className="relative" style={{ minWidth }}>
          <span ref={start} aria-hidden="true" className="absolute left-0 top-0 h-px w-px" />
          {children}
          <span ref={end} aria-hidden="true" className="absolute right-0 top-0 h-px w-px" />
        </div>
      </div>
      <div aria-hidden="true" className={cn(FADE, "left-0 bg-linear-to-r", inSight.start && "opacity-0")} />
      <div aria-hidden="true" className={cn(FADE, "right-0 bg-linear-to-l", inSight.end && "opacity-0")} />
    </div>
  );
}
