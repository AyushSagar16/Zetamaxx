"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Heatmap } from "@/components/charts/Heatmap";
import { PROGRESS_RANGES, ProgressLegend } from "@/components/charts/ProgressChart";
import { useProfile } from "@/components/ProfileLayout";
import { ProfileOverviewSkeleton, Skeleton } from "@/components/Skeleton";
import { TitledCard, EmptyState, ErrorNote } from "@/components/layout";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/Segmented";
import { api, errorMessage } from "@/lib/api";
import { formatScore, signed } from "@/lib/format";
import type { Activity, ProgressRange, Series } from "@/lib/types";

// Chart code loads after the page shell, so the profile header appears immediately.
const ProgressChart = dynamic(() => import("@/components/charts/ProgressChart").then((m) => m.ProgressChart), {
  ssr: false,
  loading: () => <div className="h-64" />,
});

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card>
      <p className="text-xs text-muted">{label}</p>
      <p className="nums mt-1 text-2xl font-semibold">{value}</p>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
    </Card>
  );
}

/** Progress is for ranked games; activity counts custom games as well. */
function Charts({ username }: { username: string }) {
  const [range, setRange] = useState<ProgressRange>("games");
  const series = useQuery({
    queryKey: ["series", username, range],
    queryFn: () => api<Series>(`/users/${username}/series?range=${range}`),
    placeholderData: keepPreviousData,
  });
  const activity = useQuery({
    queryKey: ["activity", username],
    queryFn: () => api<Activity>(`/users/${username}/activity`),
  });

  return (
    <>
      <TitledCard
        title="Ranked progress"
        aside={
          <div className="flex flex-wrap items-center gap-3">
            <ProgressLegend perGame={range === "games"} />
            <Segmented label="Range" value={range} options={PROGRESS_RANGES} onChange={setRange} />
          </div>
        }
      >
        {series.isPending ? (
          <Skeleton className="h-64" />
        ) : series.isError ? (
          // As tall as the chart, like the empty state below: the card keeps its size whatever the range holds.
          <div className="flex h-64 items-center justify-center">
            <ErrorNote>{errorMessage(series.error)}</ErrorNote>
          </div>
        ) : series.data.points.length === 0 ? (
          <div className="flex h-64 items-center justify-center">
            <EmptyState>{range === "games" ? "No ranked games yet" : "No ranked games in this period"}</EmptyState>
          </div>
        ) : (
          <div className={series.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <ProgressChart series={series.data} />
          </div>
        )}
      </TitledCard>

      <TitledCard title="Activity">
        {activity.isPending ? (
          <Skeleton className="h-39" />
        ) : activity.isError ? (
          <ErrorNote>{errorMessage(activity.error)}</ErrorNote>
        ) : (
          <Heatmap activity={activity.data} />
        )}
      </TitledCard>
    </>
  );
}

/** The profile's first page: the player's numbers and charts. The header and tabs above it
 *  come from the layout (components/ProfileLayout.tsx). */
export function ProfileView() {
  const profile = useProfile().stats;
  if (profile.isPending) return <ProfileOverviewSkeleton />;
  if (profile.isError) return null; // the header above says what went wrong
  const stats = profile.data;
  const user = stats.user;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Tile label="Personal record" value={formatScore(stats.pb)} note={`${stats.games} ranked ${stats.games === 1 ? "game" : "games"}`} />
        <Tile label="Recent average" value={formatScore(stats.recent_avg, 1)} note="last 10 ranked games" />
        <Tile
          label="Streak"
          value={`${stats.streak}`}
          note={stats.streak === 1 ? "day in a row" : "days in a row"}
        />
        <Tile
          label="Improvement"
          value={stats.improvement == null ? "–" : signed(stats.improvement)}
          note="vs 30 days ago"
        />
      </div>

      {stats.total_games === 0 ? (
        <Card>
          <EmptyState>
            {stats.is_self ? (
              <>
                No games yet.{" "}
                <Link href="/" className="text-accent-ink underline-offset-2 hover:underline">
                  Play your first one
                </Link>
                .
              </>
            ) : (
              "No games yet"
            )}
          </EmptyState>
        </Card>
      ) : (
        <Charts username={user.username} />
      )}
    </div>
  );
}
