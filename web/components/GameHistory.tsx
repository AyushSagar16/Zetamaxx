"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { CUSTOM_MODE } from "@/lib/features";
import { formatGameTime, formatLocalDate } from "@/lib/format";
import {
  DEFAULT_HISTORY,
  HISTORY_PAGE_SIZE,
  historyApiPath,
  historySearch,
  isFiltered,
  parseHistory,
  sortsByScore,
  type HistoryDates,
  type HistoryQuery,
  type HistoryType,
} from "@/lib/history";
import { settingsDifferences } from "@/lib/settings";
import type { Activity, GameHistory as HistoryPage, GameSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CrownIcon } from "./BestBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pagination, PaginationNext, PaginationPrevious, PaginationStatus } from "@/components/ui/pagination";
import { DateRangePicker } from "./DateRangePicker";
import { CARD_FILL, SkeletonRows } from "./Skeleton";
import { TitledCard, ErrorNote } from "@/components/layout";
import { Segmented } from "@/components/Segmented";

const TYPE_OPTIONS: readonly { value: HistoryType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ranked", label: "Ranked" },
  { value: "custom", label: "Custom" },
];

/** The date choices that have a name. A range picked on the calendar is the other kind ("custom"). */
type DatePreset = Exclude<HistoryDates, "custom">;
const DATE_PRESETS: readonly { value: DatePreset; label: string }[] = [
  { value: "all", label: "All dates" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "1y", label: "Last 12 months" },
];

/** What the dates button says: the preset's name, or the chosen days ("Nov 24 – Dec 8", with
 *  the years once one of them is not this year). A range with one end open says which. */
function datesLabel(view: HistoryQuery, today: string | undefined): string {
  if (view.dates !== "custom" || (!view.from && !view.to)) return DATE_PRESETS.find((preset) => preset.value === view.dates)?.label ?? "All dates";
  const year = today?.slice(0, 4);
  const withYear = [view.from, view.to].some((day) => day && year !== undefined && day.slice(0, 4) !== year);
  const day = (date: string) => formatLocalDate(date, withYear);
  if (!view.to) return `From ${day(view.from)}`;
  if (!view.from) return `Until ${day(view.to)}`;
  return view.from === view.to ? day(view.from) : `${day(view.from)} – ${day(view.to)}`;
}

/** Which page this is ("2 of 8"), then the arrows for the one before and the one after. The
 *  arrows come last and keep their places, so repeated presses land on the same button. At an
 *  end an arrow is `inactive`, not disabled: it keeps the keyboard's focus and a press does nothing. */
function Pages({ page, pages, onTurn }: { page: number; pages: number; onTurn: (page: number) => void }) {
  return (
    <Pagination>
      <PaginationStatus>
        <span className="sr-only">Page </span>
        {page} of {pages}
      </PaginationStatus>
      <PaginationPrevious inactive={page <= 1} onClick={() => onTurn(page - 1)} />
      <PaginationNext inactive={page >= pages} onClick={() => onTurn(page + 1)} />
    </Pagination>
  );
}

function SortArrow({ up }: { up: boolean }) {
  return (
    // One arrow, turned over when the order is: it swings round rather than jumping.
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("transition-transform duration-150 motion-reduce:transition-none", up && "rotate-180")}
    >
      <path d="M5 1.5v7M2 5.5l3 3 3-3" />
    </svg>
  );
}

/** The heading of a column, which sorts by it: a press on the column in force turns the order
 *  round, a press on the other sorts by that one, biggest or newest first. The arrow has its
 *  place kept while it is not shown, so the words never move; `arrowFirst` puts it on the left,
 *  for a heading whose right edge lines up with the column under it. */
function ColumnHeader({ label, order, onSort, arrowFirst = false }: { label: string; order: "ascending" | "descending" | null; onSort: () => void; arrowFirst?: boolean }) {
  return (
    <div role="columnheader" aria-sort={order ?? undefined}>
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "group -mx-1.5 flex h-7 items-center gap-1 rounded-md px-1.5 text-xs transition-colors duration-150 hover:text-text pointer-coarse:h-9",
          arrowFirst && "flex-row-reverse",
          order ? "font-medium text-text" : "text-muted",
        )}
      >
        {label}
        <span className={order ? "" : "opacity-0 transition-opacity duration-150 group-hover:opacity-50"}>
          <SortArrow up={order === "ascending"} />
        </span>
      </button>
    </div>
  );
}

/** One game: when it was played and, for a custom game, what was custom about it, then the
 *  score. The whole line opens the game's results (the link is stretched over it). */
function GameRow({ game, today, isRecord }: { game: GameSummary; today: string; isRecord: boolean }) {
  const custom = game.is_ranked ? [] : settingsDifferences(game.settings);
  return (
    <div role="row" className="relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors duration-150 hover:bg-bg">
      {/* The time alone on the left, so the column reads as a list of dates; a custom game's
          settings are set apart in a chip after it (under it on a phone). */}
      <div role="cell" className="flex min-w-0 flex-1 flex-col items-start gap-1 text-xs text-muted sm:flex-row sm:items-center sm:gap-2.5">
        <Link href={`/results/${game.id}`} className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent">
          {formatGameTime(game.local_finished_at, today)}
        </Link>
        {!game.is_ranked && (
          <Badge variant="chip" data-testid="custom-settings">
            <span className="font-medium text-text">Custom</span>
            {custom.map((part) => (
              <span key={part}> · {part}</span>
            ))}
          </Badge>
        )}
      </div>
      <div role="cell" title={isRecord ? "Personal record" : undefined} className={cn("nums flex items-center gap-1 text-lg font-semibold", isRecord && "text-accent-ink")}>
        {isRecord && <CrownIcon />}
        {game.score}
        {isRecord && <span className="sr-only"> (personal record)</span>}
      </div>
    </div>
  );
}

/** A player's match history: every game, ranked and custom, twenty to a numbered page, with a
 *  choice of type and dates in the card's heading and of order in the list's own (a press on
 *  "Date" or "Score"). That choice and the page are kept in the address
 *  (lib/history.ts). `record` is the player's ranked record: a ranked game that matches it wears
 *  the crown.
 *
 *  Days are the player's own. Each game is listed at the local time it was played, and "Today",
 *  "Yesterday" and the date choices count from today where the player lives (the API says which
 *  day that is), not where the viewer is. */
export function GameHistory({ username, record }: { username: string; record: number | null }) {
  const pathname = usePathname();
  const view = parseHistory(useSearchParams());

  const query = useQuery({
    queryKey: ["games", username, historyApiPath(username, view)],
    queryFn: () => api<HistoryPage>(historyApiPath(username, view)),
    // While another page or filter loads, the rows on screen stay up (dimmed), so the card keeps
    // its height. Never across players: one player's games must not stand in for another's.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === username ? keepPreviousData(previous) : undefined),
  });

  // The address is changed in place: the router keeps `useSearchParams` in step with it, and
  // nothing is fetched from the web server. A new page is a new history entry, so Back returns
  // to the page before; a change of filter or order replaces the current one.
  const show = (next: HistoryQuery, how: "push" | "replace") => {
    const search = historySearch(next);
    const address = search ? `${pathname}?${search}` : pathname;
    if (how === "push") window.history.pushState(null, "", address);
    else window.history.replaceState(null, "", address);
  };
  const change = (to: Partial<HistoryQuery>) => show({ ...view, ...to, page: 1 }, "replace");
  // The page is not scrolled: full pages are the same height, so the page buttons stay under
  // the pointer from one to the next. Only a short last page draws the card in.
  const turnTo = (page: number) => show({ ...view, page }, "push");

  // A page past the end (an old link, a filter that shortened the list) comes back as the last
  // page: say so in the address too.
  const served = query.data && !query.isPlaceholderData ? query.data.page : null;
  useEffect(() => {
    if (served !== null && served !== view.page) show({ ...view, page: served }, "replace");
  });

  // The dates window hangs from the row of controls: as wide as it on a phone, and ending at
  // its right edge otherwise.
  const controlsRow = useRef<HTMLDivElement>(null);
  // The days with games, for the calendar's dots. The overview's heatmap asks for the same
  // thing, so this is usually already in hand; it reaches back a year, like the heatmap.
  const activity = useQuery({ queryKey: ["activity", username], queryFn: () => api<Activity>(`/users/${username}/activity`) });
  const played = useMemo(() => new Set(activity.data?.days.filter((day) => day.games > 0).map((day) => day.date)), [activity.data]);

  const controls = (
    <div ref={controlsRow} className="flex flex-wrap items-center gap-2 max-sm:w-full sm:justify-end">
      {CUSTOM_MODE && (
        <Segmented
          label="Type of game"
          value={view.type}
          options={TYPE_OPTIONS}
          // Scores only compare between ranked games: leaving "Ranked" gives up a score order.
          onChange={(type) => change({ type, sort: type !== "ranked" && sortsByScore(view.sort) ? "newest" : view.sort })}
        />
      )}
      <DateRangePicker
        label={datesLabel(view, query.data?.today)}
        presets={DATE_PRESETS}
        preset={view.dates === "custom" ? null : view.dates}
        from={view.from}
        to={view.to}
        today={query.data?.today}
        marked={played}
        anchor={controlsRow}
        onPreset={(dates) => change({ dates, from: "", to: "" })}
        onRange={(from, to) => change({ dates: "custom", from, to })}
      />
    </div>
  );

  // A score order is a ranked list, so sorting by score also chooses "Ranked".
  const byScore = sortsByScore(view.sort);
  const sortByDate = () => change({ sort: view.sort === "newest" ? "oldest" : "newest" });
  const sortByScore = () => change({ sort: view.sort === "score_desc" ? "score_asc" : "score_desc", type: "ranked" });

  let body: ReactNode;
  if (query.isPending) {
    body = <SkeletonRows className="flex-1" />;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-center pb-4">
        <ErrorNote>{errorMessage(query.error)}</ErrorNote>
        <Button size="sm" onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    );
  } else if (query.data.total === 0) {
    body = (
      <div className={cn("flex flex-col items-center gap-3 py-8 transition-opacity duration-150", query.isPlaceholderData && "opacity-60")}>
        <p className="text-sm text-muted">{isFiltered(view) ? "No games match these filters" : "No games yet"}</p>
        {isFiltered(view) && (
          <Button size="sm" onClick={() => show(DEFAULT_HISTORY, "replace")}>
            Clear filters
          </Button>
        )}
      </div>
    );
  } else {
    const { items, total, page, pages, today } = query.data;
    const first = (page - 1) * HISTORY_PAGE_SIZE + 1;
    body = (
      <>
        {/* A table to a screen reader (so each heading can say how its column is sorted), a
            plain list of lines to the eye. */}
        <div role="table" aria-label="Games">
          <div role="rowgroup">
            <div role="row" className="flex items-center justify-between">
              <ColumnHeader label="Date" order={byScore ? null : view.sort === "oldest" ? "ascending" : "descending"} onSort={sortByDate} />
              <ColumnHeader label="Score" order={!byScore ? null : view.sort === "score_asc" ? "ascending" : "descending"} onSort={sortByScore} arrowFirst />
            </div>
          </div>
          <div role="rowgroup" className={cn("divide-y divide-border border-t border-border transition-opacity duration-150", query.isPlaceholderData && "opacity-60")}>
            {items.map((game) => (
              <div key={game.id}>
                <GameRow game={game} today={today} isRecord={game.is_ranked && record !== null && game.score === record} />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex min-h-8 items-center justify-between gap-3">
          <p className="nums text-xs text-muted" aria-live="polite">
            {pages > 1 ? `${first}–${first + items.length - 1} of ${total}` : `${total} ${total === 1 ? "game" : "games"}`}
          </p>
          {pages > 1 && <Pages page={page} pages={pages} onTurn={turnTo} />}
        </div>
      </>
    );
  }

  return (
    <TitledCard title="Match history" aside={controls} className={query.isPending ? `flex flex-col ${CARD_FILL}` : ""}>
      {body}
    </TitledCard>
  );
}
