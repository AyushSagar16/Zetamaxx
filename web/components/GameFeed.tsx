"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { formatGameTime, viewerLocal } from "@/lib/format";
import type { GameSummary, Page } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { CrownIcon } from "./BestBadge";
import { Button } from "@/components/ui/button";
import { CARD_MIN_FILL, Skeleton, SkeletonRows } from "./Skeleton";
import { TitledCard, ErrorNote } from "@/components/layout";
import { displayName } from "./UserLink";

/** One game: a line that opens its results, laid out like a line of a player's match history
 *  with the player on it, and dated the same way ("Today at …", "Yesterday at …", then the
 *  date). The date and time are on the viewer's own clock, like the rest of this page, so
 *  `today` is the viewer's date, not the friend's. */
function GameLine({ game, today, isRecord }: { game: GameSummary; today: string; isRecord: boolean }) {
  return (
    <Link
      href={`/results/${game.id}`}
      data-game
      className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors duration-150 hover:bg-bg"
    >
      <Avatar user={game.user} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{displayName(game.user)}</span>
        <span className="block text-xs text-muted">{formatGameTime(viewerLocal(game.finished_at), today)}</span>
      </span>
      <span title={isRecord ? "Personal record" : undefined} className={cn("nums flex items-center gap-1 text-lg font-semibold", isRecord && "text-accent-ink")}>
        {isRecord && <CrownIcon />}
        {game.score}
        {isRecord && <span className="sr-only"> (personal record)</span>}
      </span>
    </Link>
  );
}

/** The card of other players' ranked games: every game by every friend, or by every member of
 *  a group, newest first, one to a line, like a player's match history. `path` is the feed's
 *  API path ("/friends/feed"); `records` is each player's record by username, to mark the
 *  games that match it; `now` is the page's one reading of the clock, which decides what
 *  "today" is for every line; `empty` is what the card says when there are no games.
 *  `className` places the card's cell in the page's grid.
 *
 *  The list scrolls inside the card, and more games arrive as its end comes near: the page
 *  itself never grows with it. There is no scrollbar; the games fade out towards an end of the
 *  list that is out of sight. Beside the other cards (from `md`) the card is as tall as its
 *  games, up to the bottom of the window, or to the bottom of those cards when they run on
 *  past it: it is laid over its cell, not in it, so the row of the grid is sized by its
 *  neighbours and by the cell's own least height, and the card can be no taller than that.
 *  With no games to show (none yet, loading, or failed) the card is in its cell as usual and
 *  reaches the bottom of the window, whatever the height of the cards beside it. Under the
 *  other cards, on a narrow screen, the list is as tall as its games up to a fixed height.
 *
 *  `stacked` is for a card that has its own row at every width (a group's page): it is always
 *  laid out the narrow screen's way, as tall as its games up to that fixed height. */
export function GameFeed({
  path,
  records,
  now,
  title,
  empty,
  stacked = false,
  className,
}: {
  path: string;
  records: Record<string, number | null>;
  now: number;
  title: ReactNode;
  empty: string;
  stacked?: boolean;
  className?: string;
}) {
  const today = viewerLocal(new Date(now).toISOString()).slice(0, 10);
  const query = useInfiniteQuery({
    queryKey: ["games", path],
    queryFn: ({ pageParam }) => api<Page<GameSummary>>(pageParam ? `${path}?cursor=${encodeURIComponent(pageParam)}` : path),
    initialPageParam: "",
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const scroller = useRef<HTMLDivElement>(null);
  /** The placeholder lines after the last game: when they come near the visible part of the
   *  list, the next games are asked for. */
  const more = useRef<HTMLDivElement>(null);

  const games = query.data?.pages.flatMap((page) => page.items) ?? [];
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const loaded = games.length;
  useEffect(() => {
    const root = scroller.current;
    const end = more.current;
    // Set up again after every page: if the end is still in view (a tall card, a short page),
    // the observer's first report asks for the next one straight away.
    if (!root || !end || isFetchingNextPage) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && fetchNextPage(), { root, rootMargin: "0px 0px 240px 0px" });
    observer.observe(end);
    return () => observer.disconnect();
  }, [loaded, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  // Which ends of the list are in sight. The list has no scrollbar (it would take room from
  // the lines, or sit on top of the scores); an end that is out of sight is shown by the games
  // fading out towards it instead.
  const start = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [inSight, setInSight] = useState({ start: true, end: true });
  const listed = loaded > 0;
  useEffect(() => {
    const root = scroller.current;
    if (!root || !start.current || !end.current) return;
    const observer = new IntersectionObserver(
      (entries) =>
        setInSight((seen) => {
          const next = { ...seen };
          for (const entry of entries) next[entry.target === start.current ? "start" : "end"] = entry.isIntersecting;
          return next;
        }),
      { root },
    );
    observer.observe(start.current);
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [listed]);

  if (!listed) {
    return (
      <div className={cn("md:self-start", className)}>
        <TitledCard title={title} className={cn("flex flex-col", !stacked && CARD_MIN_FILL)}>
          {query.isPending ? (
            // Growing from nothing, not from its own height: the card's height is only a
            // minimum, and twenty-four placeholder rows would otherwise stretch it. A stacked
            // card has no height to fill, so it shows three rows, the rest wrapped out of sight.
            <SkeletonRows className={stacked ? "h-34" : "md:grow md:basis-0"} />
          ) : query.isError ? (
            <ErrorNote>{errorMessage(query.error)}</ErrorNote>
          ) : (
            // In the middle of the card.
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center text-sm text-muted">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="7.5" cy="6.5" r="2.75" />
                <path d="M2.5 16.5c0-2.6 2.2-4.5 5-4.5s5 1.9 5 4.5M13 4.1a2.75 2.75 0 0 1 0 4.8M14.8 12.3c1.6.6 2.7 2.1 2.7 4.2" />
              </svg>
              <p>{empty}</p>
            </div>
          )}
        </TitledCard>
      </div>
    );
  }

  return (
    // The cell is never shorter than the room down to the bottom of the window, so neither is
    // the most the card may grow to.
    <div className={cn(!stacked && "md:relative", !stacked && CARD_MIN_FILL, className)}>
      <TitledCard title={title} className={cn("flex flex-col overflow-hidden", !stacked && "md:absolute md:inset-x-0 md:top-0 md:max-h-full")}>
        {/* The list and the two fades over its ends. It runs down to the card's own bottom edge,
            so the games go out of sight there, and is as wide as the lines' hover fill, which
            reaches 8px into the card's padding on each side. */}
        <div className="relative -mx-2 -mt-3 -mb-4 flex min-h-0 flex-col sm:-mb-5">
          {/* No scrollbar: see `inSight` above. Its padding stands in for the card's: under the
              last game as much as under the last line of the leaderboard beside it, above the
              first enough for a focus ring. Positioned: a line's text for screen readers is laid
              out against it, and would otherwise stretch the page by the height of the games
              scrolled out of sight. */}
          <div ref={scroller} data-feed-scroll className={cn("relative min-h-0 overflow-y-auto px-2 pt-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:pb-3", stacked ? "max-h-120" : "max-md:max-h-120")}>
            <div ref={start} />
            <ul>
              {games.map((game) => {
                const record = records[game.user.username] ?? null;
                return (
                  <li key={game.id} className="appear">
                    <GameLine game={game} today={today} isRecord={record != null && game.score >= record} />
                  </li>
                );
              })}
            </ul>
            {isFetchNextPageError ? (
              // The games already shown stay; the rest can be asked for again.
              <div className="flex flex-col items-center gap-1 py-4">
                <p role="alert" className="text-center text-sm text-danger">
                  {errorMessage(query.error)}
                </p>
                <Button variant="ghost" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                  {isFetchingNextPage ? "Loading…" : "Try again"}
                </Button>
              </div>
            ) : (
              hasNextPage && (
                <div ref={more} aria-hidden="true" className="space-y-2 py-2">
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                </div>
              )
            )}
            <div ref={end} />
          </div>
          <div aria-hidden="true" data-fade="start" className={cn(FADE, "top-0 h-6 bg-linear-to-b", inSight.start && "opacity-0")} />
          <div aria-hidden="true" data-fade="end" className={cn(FADE, "bottom-0 h-14 bg-linear-to-t", inSight.end && "opacity-0")} />
        </div>
      </TitledCard>
    </div>
  );
}

/** The card's own colour thinning out over one end of the list: there are more games that way. */
const FADE = "pointer-events-none absolute inset-x-0 from-surface to-transparent transition-opacity duration-150 motion-reduce:transition-none";
