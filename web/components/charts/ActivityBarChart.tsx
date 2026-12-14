"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatLocalDate } from "@/lib/format";
import { roundTicks } from "@/lib/ticks";
import type { AdminActivity, AdminDay } from "@/lib/types";
import { AXIS_LINE, AXIS_TICK, CUSTOM_BAR, TOOLTIP_BOX } from "./theme";

export const ADMIN_RANGES = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
] as const;

/** What a chart's bars count: the games played, or the different players who played. */
export type AdminMetric = "games" | "players";

/** One and many of what a metric counts, for the tooltip and the chart's description. */
const NOUN: Record<AdminMetric, [string, string]> = {
  games: ["game", "games"],
  players: ["player", "players"],
};

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 rounded-xs" style={{ background: color }} />;
}

/** Which blue is which, for the games view: its bars are in two parts. */
export function GamesLegend() {
  return (
    <div className="flex gap-4 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <Swatch color="var(--accent)" /> Ranked
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch color={CUSTOM_BAR} /> Custom
      </span>
    </div>
  );
}

function DayTooltip({ active, payload, metric }: { active?: boolean; payload?: readonly { payload: AdminDay }[]; metric: AdminMetric }) {
  const day = active ? payload?.[0]?.payload : undefined;
  if (!day) return null;
  const count = day[metric];
  return (
    <div className={TOOLTIP_BOX}>
      <p className="mb-1 text-muted">{formatLocalDate(day.date, true)}</p>
      <p className="nums">
        <strong className="font-medium">{count}</strong> <span className="text-muted">{NOUN[metric][count === 1 ? 0 : 1]}</span>
      </p>
      {metric === "games" && count > 0 && (
        <>
          <p className="nums mt-1 flex items-center gap-2">
            <Swatch color="var(--accent)" /> <strong className="font-medium">{day.ranked}</strong> <span className="text-muted">ranked</span>
          </p>
          <p className="nums flex items-center gap-2">
            <Swatch color={CUSTOM_BAR} /> <strong className="font-medium">{day.custom}</strong> <span className="text-muted">custom</span>
          </p>
        </>
      )}
    </div>
  );
}

/** One bar a day, days with nothing included, for everyone together: the games played (ranked
 *  under custom in one bar) or the players who played. */
export function ActivityBarChart({ activity, metric }: { activity: AdminActivity; metric: AdminMetric }) {
  const { days } = activity;
  const yTicks = roundTicks(0, Math.max(1, ...days.map((day) => day[metric])));
  const bar = { maxBarSize: 48, isAnimationActive: false } as const;
  return (
    <div className="h-48 w-full" role="img" aria-label={`${NOUN[metric][1]} each day from ${days[0].date} to ${days[days.length - 1].date}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={days} margin={{ top: 8, right: 12, bottom: 0, left: -12 }} barCategoryGap={days.length > 30 ? 1 : "20%"}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
          <XAxis
            dataKey="date"
            tickFormatter={(date) => formatLocalDate(String(date))}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={AXIS_LINE}
            interval="preserveStartEnd"
            minTickGap={32}
          />
          <YAxis
            domain={[0, yTicks[yTicks.length - 1]]}
            ticks={yTicks}
            allowDecimals={false}
            tick={{ ...AXIS_TICK, fontFamily: "var(--font-mono)" }}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <Tooltip content={<DayTooltip metric={metric} />} cursor={{ fill: "var(--border)", fillOpacity: 0.4 }} />
          {metric === "games" ? (
            <>
              <Bar dataKey="ranked" stackId="games" fill="var(--accent)" {...bar} />
              <Bar dataKey="custom" stackId="games" fill={CUSTOM_BAR} {...bar} />
            </>
          ) : (
            <Bar dataKey={metric} fill="var(--accent)" {...bar} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
