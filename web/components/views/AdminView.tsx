"use client";

import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import NotFound from "@/app/not-found";
import { DEFAULT_ADMIN_SORT, sortPlayers, totals, type AdminColumn, type AdminSort } from "@/lib/admin";
import { api, errorMessage } from "@/lib/api";
import { formatLocalDate, formatLocalDateTime, formatWhen, viewerLocal } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import type { AdminActivity, AdminRange, AdminUser, AdminUsers } from "@/lib/types";
import { ADMIN_RANGES, ActivityBarChart, GamesLegend, type AdminMetric } from "@/components/charts/ActivityBarChart";
import { EmptyState, ErrorNote, PageShell, TitledCard } from "@/components/layout";
import { Segmented } from "@/components/Segmented";
import { SideScroll } from "@/components/SideScroll";
import { Skeleton } from "@/components/Skeleton";
import { UserLink } from "@/components/UserLink";

const TITLE = "Admin dashboard";

/** The card of the two charts, one over the other: its heading holds the one range they share,
 *  so it is plain what the range applies to. */
function ChartsCard({ range, games, players }: { range: ReactNode; games: ReactNode; players: ReactNode }) {
  return (
    <TitledCard title="Daily activity" aside={range}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs text-muted">Games</h3>
        <GamesLegend />
      </div>
      {games}
      <h3 className="mb-2 mt-6 text-xs text-muted">Active players</h3>
      {players}
    </TitledCard>
  );
}

/** What the page is until it is known who is asking: nothing. To anyone but the admin it is
 *  the "not found" page, so it must not show the dashboard's frame first. */
export function AdminWait() {
  return <main className="flex-1" aria-busy="true" />;
}

function RowsSkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-10" />
      ))}
    </div>
  );
}

/** One of the two charts: the same days, counted one way. */
function ActivityChart({ activity, metric }: { activity: UseQueryResult<AdminActivity>; metric: AdminMetric }) {
  if (activity.isPending) return <Skeleton className="h-48" />;
  if (activity.isError) {
    return (
      <div className="flex h-48 items-center justify-center">
        <ErrorNote>{errorMessage(activity.error)}</ErrorNote>
      </div>
    );
  }
  return (
    <div className={activity.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
      {/* At least 8px a day: on a narrow screen 90 days scroll sideways, newest in sight
          first, rather than thin out to hairlines. */}
      <SideScroll minWidth={48 + activity.data.days.length * 8} fromEnd>
        <ActivityBarChart activity={activity.data} metric={metric} />
      </SideScroll>
    </div>
  );
}

const NUMBER = "nums px-3 py-2.5 text-right";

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

// The columns after the player, in the order they stand in the table (the player's own column
// has no visible heading: what it holds is plain). All of them are set to the right of columns
// of one width, so they are evenly spaced; the arrow comes before the word, so the word stays
// over what is under it.
const COLUMNS: { column: AdminColumn; label: string }[] = [
  { column: "last", label: "Last played" },
  { column: "joined", label: "Joined" },
  { column: "games", label: "Games" },
  { column: "week", label: "Last 7 days" },
  { column: "pb", label: "High score" },
];

/** A column's heading, which sorts by it: a first press from the top, a second press turns
 *  the order round. As in the match history. */
function SortHeading({ label, order, onSort, className }: { label: string; order: "ascending" | "descending" | null; onSort: () => void; className?: string }) {
  return (
    <th scope="col" aria-sort={order ?? undefined} className={cn("whitespace-nowrap px-3 pb-2 font-normal", className)}>
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "group -mx-1.5 ml-auto flex h-7 flex-row-reverse items-center gap-1 rounded-md px-1.5 text-xs transition-colors duration-150 hover:text-text pointer-coarse:h-9",
          order ? "font-medium text-text" : "text-muted",
        )}
      >
        {label}
        <span className={order ? "" : "opacity-0 transition-opacity duration-150 group-hover:opacity-50"}>
          <SortArrow up={order === "ascending"} />
        </span>
      </button>
    </th>
  );
}

/** The figures of one line, a player's or everyone's: the cells after the first. `joined` is
 *  what stands under "Joined": a player's date, or for everyone the newcomers of the week. */
function Figures({ of: row, joined, now }: { of: Omit<AdminUser, "user" | "created_at">; joined: ReactNode; now: number }) {
  const last = row.last_played_at;
  return (
    <>
      <td className="whitespace-nowrap px-3 py-2.5 text-right text-muted" title={last ? formatLocalDateTime(viewerLocal(last)) : undefined}>
        {last ? formatWhen(last, now) : "Never"}
      </td>
      {joined}
      <td className={NUMBER}>{row.games}</td>
      <td className={NUMBER}>{row.week_games}</td>
      <td className={cn(NUMBER, "rounded-r-lg pr-2 font-medium")}>{row.pb ?? "–"}</td>
    </>
  );
}

const JOINED = "whitespace-nowrap px-3 py-2.5 text-right text-muted";

function PlayerRow({ player, now }: { player: AdminUser; now: number }) {
  // The day they signed up on the admin's own clock, with the year once it is not this one.
  const joined = viewerLocal(player.created_at);
  const thisYear = viewerLocal(new Date(now).toISOString()).slice(0, 4);
  return (
    // The fill is on the cells, whose outer corners are rounded: a row's own background is not
    // cut to its cells' corners.
    <tr className="*:transition-colors *:duration-150 hover:*:bg-bg">
      {/* A long name is cut short, not the column widened. */}
      <td className="rounded-l-lg py-2.5 pl-2 pr-3">
        <UserLink user={player.user} sub={player.user.display_name ? player.user.username : undefined} />
      </td>
      <Figures
        of={player}
        now={now}
        joined={
          <td className={JOINED} title={formatLocalDateTime(joined)}>
            {formatLocalDate(joined.slice(0, 10), joined.slice(0, 4) !== thisYear)}
          </td>
        }
      />
    </tr>
  );
}

/** Everyone together, on a tinted line that is always the first, however the players under it
 *  are sorted. As tall as a player's line (a 28px picture and 10px above and below). */
function TotalsRow({ players, now }: { players: AdminUser[]; now: number }) {
  const all = totals(players, now);
  return (
    <tr className="*:bg-bg">
      <th scope="row" className="h-12 whitespace-nowrap rounded-l-lg py-2.5 pl-2 pr-3 text-left font-medium">
        All players <span className="nums ml-1 font-normal text-muted">{players.length}</span>
      </th>
      <Figures
        of={all}
        now={now}
        joined={
          <td className={JOINED}>
            <span className="nums text-text">{all.joined_week}</span> in 7 days
          </td>
        }
      />
    </tr>
  );
}

function PlayersCard() {
  // One reading of the clock for the whole list, so two rows never disagree about "now".
  const [now] = useState(() => Date.now());
  const [sort, setSort] = useState<AdminSort>(DEFAULT_ADMIN_SORT);
  const players = useQuery({ queryKey: ["admin", "users"], queryFn: () => api<AdminUsers>("/admin/users") });
  return (
    <TitledCard title="Players">
      {players.isPending ? (
        <RowsSkeleton />
      ) : players.isError ? (
        <ErrorNote>{errorMessage(players.error)}</ErrorNote>
      ) : players.data.users.length === 0 ? (
        <EmptyState>Nobody else has signed up yet</EmptyState>
      ) : (
        // 704px: under that the six columns are too narrow to read, and the table scrolls instead.
        <SideScroll minWidth={704}>
          {/* A fixed layout with no widths given: all six columns are exactly as wide as each other. */}
          {/* Separate borders (with no gap), not collapsed: cells of a collapsed table have no rounded corners. */}
          <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Player</span>
                </th>
                {COLUMNS.map(({ column, label }, index) => (
                  <SortHeading
                    key={column}
                    label={label}
                    order={sort.column !== column ? null : sort.ascending ? "ascending" : "descending"}
                    onSort={() => setSort({ column, ascending: sort.column === column && !sort.ascending })}
                    className={index === COLUMNS.length - 1 ? "pr-2" : undefined}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              <TotalsRow players={players.data.users} now={now} />
              {sortPlayers(players.data.users, sort).map((player) => (
                <PlayerRow key={player.user.username} player={player} now={now} />
              ))}
            </tbody>
          </table>
        </SideScroll>
      )}
    </TitledCard>
  );
}

/** The admin's page: the games and the active players of each day, two charts in one card
 *  over the one range chosen in its heading, and every player. It is for the one player the API calls the
 *  admin (`is_admin` on /api/me); to anyone else it is the "not found" page, and the API
 *  refuses them the data whatever this page does. */
export function AdminView() {
  const { me, isLoaded, isSignedIn } = useMe();
  const admin = !!me?.is_admin;
  const [range, setRange] = useState<AdminRange>("30d");
  const activity = useQuery({
    queryKey: ["admin", "activity", range],
    queryFn: () => api<AdminActivity>(`/admin/activity?range=${range}`),
    placeholderData: keepPreviousData,
    enabled: admin,
  });
  if (!isLoaded) return <AdminWait />;
  // Signed in, but who as is not known: the account did not load. That is not "not found",
  // which is what the admin would otherwise be told whenever the API is out of reach.
  if (isSignedIn && !me) {
    return (
      <PageShell>
        <ErrorNote>Could not load your account. Reload the page to try again.</ErrorNote>
      </PageShell>
    );
  }
  if (!admin) {
    return (
      <>
        <title>Not found · Zetamaxx</title>
        <NotFound />
      </>
    );
  }
  return (
    <PageShell title={TITLE}>
      {/* Named here, not in the page's metadata, which everyone who opens the address is served. */}
      <title>Admin · Zetamaxx</title>
      <div className="space-y-4">
        <ChartsCard
          range={<Segmented label="Range" value={range} options={ADMIN_RANGES} onChange={setRange} />}
          games={<ActivityChart activity={activity} metric="games" />}
          players={<ActivityChart activity={activity} metric="players" />}
        />
        <PlayersCard />
      </div>
    </PageShell>
  );
}
