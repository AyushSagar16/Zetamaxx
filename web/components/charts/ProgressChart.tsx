"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dayNumber, fromDayNumber } from "@/lib/dates";
import { formatLocalDate, formatLocalDateTime } from "@/lib/format";
import { roundTicks } from "@/lib/ticks";
import type { GamePoint, Series } from "@/lib/types";
import { AXIS_LINE, AXIS_TICK, LINE_WIDTH, TOOLTIP_BOX } from "./theme";

// The API decides how many games the first range holds (SERIES_GAMES in api/app/services/stats.py).
export const PROGRESS_RANGES = [
  { value: "games", label: "25 games" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
] as const;

/** One plotted point: a single game (the games view) or a whole day (the day views). */
type Row = {
  /** Position along the axis: the game's place in the sequence, or the day in days since 1970. */
  x: number;
  when: string;
  value: number;
  valueLabel: string;
  rolling_avg: number;
  note?: string;
};

function toRows(series: Series): Row[] {
  if (series.per === "game") {
    return series.points.map((game, index) => ({
      x: index,
      when: formatLocalDateTime(game.at),
      value: game.score,
      valueLabel: "score",
      rolling_avg: game.rolling_avg,
    }));
  }
  return series.points.map((day) => ({
    x: dayNumber(day.date),
    when: formatLocalDate(day.date, true),
    value: day.best,
    valueLabel: "best",
    rolling_avg: day.rolling_avg,
    note: `${day.games} ${day.games === 1 ? "game" : "games"} · day average ${day.avg.toFixed(1)}`,
  }));
}

/** The games view's days: each is a run of neighbouring games played on one date. */
type DayRun = { date: string; first: number; last: number };

function dayRuns(games: GamePoint[]): DayRun[] {
  const runs: DayRun[] = [];
  games.forEach((game, index) => {
    const date = game.at.slice(0, 10);
    const run = runs.at(-1);
    if (run?.date === date) run.last = index;
    else runs.push({ date, first: index, last: index });
  });
  return runs;
}

function ProgressTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload: Row }[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className={TOOLTIP_BOX}>
      <p className="mb-1 text-muted">{row.when}</p>
      <p className="nums flex items-center gap-2">
        <span className="inline-block h-0.5 w-3 bg-accent" /> <strong className="font-medium">{row.value}</strong>
        <span className="text-muted">{row.valueLabel}</span>
      </p>
      <p className="nums flex items-center gap-2">
        <span className="inline-block h-0.5 w-3 bg-(--chart-grey)" /> <strong className="font-medium">{row.rolling_avg.toFixed(1)}</strong>
        <span className="text-muted">7-game average</span>
      </p>
      {row.note && <p className="mt-1 text-muted">{row.note}</p>}
    </div>
  );
}

export function ProgressLegend({ perGame }: { perGame: boolean }) {
  return (
    <div className="flex gap-4 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-3 bg-accent" /> {perGame ? "Each game" : "Daily best"}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-3 bg-(--chart-grey)" /> 7-game average
      </span>
    </div>
  );
}

/**
 * Scores with the 7-game rolling average.
 *
 * The games view gives every game the same width, in the order played, so a
 * sitting of five games reads as five points however close together they were.
 * Each day is labelled under its own games, with a faint line where the date
 * changes. The day views plot each day's best on a real time axis.
 */
export function ProgressChart({ series }: { series: Series }) {
  const rows = toRows(series);
  const perGame = series.per === "game";
  const runs = series.per === "game" ? dayRuns(series.points) : [];
  const dateAt = new Map(runs.map((run) => [(run.first + run.last) / 2, run.date]));
  const yTicks = roundTicks(
    Math.min(...rows.map((row) => Math.min(row.value, row.rolling_avg))),
    Math.max(...rows.map((row) => Math.max(row.value, row.rolling_avg))),
  );

  return (
    <div
      className="h-64 w-full"
      role="img"
      aria-label={
        perGame
          ? `Score of each of the last ${rows.length} games, from ${series.from} to ${series.to}`
          : `Daily best score from ${series.from} to ${series.to}`
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
          {perGame ? (
            <XAxis
              dataKey="x"
              type="number"
              // Half a game of room at each end, so the first and last points sit clear of the edges.
              domain={[-0.5, rows.length - 0.5]}
              ticks={[...dateAt.keys()]}
              tickFormatter={(at) => formatLocalDate(dateAt.get(Number(at)) ?? "")}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={AXIS_LINE}
              minTickGap={16}
            />
          ) : (
            <XAxis
              dataKey="x"
              type="number"
              domain={[dayNumber(series.from), dayNumber(series.to)]}
              tickFormatter={(day) => formatLocalDate(fromDayNumber(Number(day)))}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={AXIS_LINE}
              tickCount={6}
              minTickGap={32}
            />
          )}
          <YAxis
            domain={[yTicks[0], yTicks[yTicks.length - 1]]}
            ticks={yTicks}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          {runs.slice(1).map((run) => (
            <ReferenceLine key={run.first} x={run.first - 0.5} stroke="var(--border)" strokeOpacity={0.6} />
          ))}
          <Tooltip content={<ProgressTooltip />} cursor={{ stroke: "var(--muted)", strokeWidth: 1 }} />
          <Line
            dataKey="rolling_avg"
            stroke="var(--chart-grey)"
            strokeWidth={LINE_WIDTH}
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="value"
            stroke="var(--accent)"
            strokeWidth={LINE_WIDTH}
            dot={rows.length <= 45 ? { r: 2.5, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 1 } : false}
            activeDot={{ r: 4, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
