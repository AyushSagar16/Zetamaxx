"use client";

import { Area, ComposedChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatChance } from "@/lib/format";
import { roundTicks } from "@/lib/ticks";
import type { FittedScoreRange, ScoreRangeRow } from "@/lib/types";
import { AXIS_LINE, AXIS_TICK, LINE_WIDTH, TOOLTIP_BOX } from "./theme";

// The curve is drawn through this many points to a score, so that it is smooth however narrow.
const STEPS = 4;
// How much of a score's width its bar takes.
const BAR = 0.8;

/** The bell curve's height at `x`: the chance of a score, to a score of width. That is the
 *  scale of the bars too (each a share of the games), so the two can be compared. */
function density(x: number, centre: number, spread: number): number {
  const z = (x - centre) / spread;
  return Math.exp(-0.5 * z * z) / (spread * Math.sqrt(2 * Math.PI));
}

type Point = { x: number; curve: number };

function RangeTooltip({
  active,
  payload,
  rows,
  last,
  games,
}: {
  active?: boolean;
  payload?: readonly { payload: Point }[];
  rows: Map<number, ScoreRangeRow>;
  last: number;
  games: number;
}) {
  // The pointer is over a point of the curve; the score is the whole number it is nearest
  // (the curve's very last point is half a score past the last one).
  const row = active && payload?.[0] ? rows.get(Math.min(last, Math.round(payload[0].payload.x))) : undefined;
  if (!row) return null;
  const played = row.games + row.excluded;
  return (
    <div className={TOOLTIP_BOX}>
      <p className="nums mb-1 font-medium">Score {row.score}</p>
      <p className="nums flex justify-between gap-4">
        <span className="text-muted">{row.score} or more</span> <strong className="font-medium">{formatChance(row.at_least)}</strong>
      </p>
      <p className="nums flex justify-between gap-4">
        <span className="text-muted">Exactly {row.score}</span> <strong className="font-medium">{formatChance(row.exact)}</strong>
      </p>
      {played > 0 && (
        <p className="nums mt-1 text-muted">
          {played} of the last {games} games{row.excluded > 0 && ", not counted"}
        </p>
      )}
    </div>
  );
}

/** "Record 52", written to the left of the record's line: the record is never left of the
 *  curve's middle, so there is always room on that side. */
function RecordLabel({ viewBox, record }: { viewBox?: { x?: number; y?: number }; record: number }) {
  return (
    <text x={(viewBox?.x ?? 0) - 6} y={(viewBox?.y ?? 0) + 10} textAnchor="end" fill="var(--muted)" fontSize={12}>
      Record {record}
    </text>
  );
}

export function ScoreRangeLegend({ excluded }: { excluded: number }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-3 bg-accent" /> Likely scores
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 rounded-xs bg-accent/30" /> Recent games
      </span>
      {excluded > 0 && (
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-xs bg-(--chart-grey)/50" /> {excluded} unusual{" "}
          {excluded === 1 ? "game" : "games"} not counted
        </span>
      )}
    </div>
  );
}

/**
 * Where a ranked score is likely to land: a bell curve over bars of the recent games it was
 * fitted to (api/app/services/score_range.py does the fitting).
 *
 * Across is the score; up is the chance of exactly that score, which is why the axis that
 * way has no numbers: a 13% peak reads as "I rarely score my usual score". What a player
 * wants, the chance of a score or better, is in the tooltip. Games set aside as
 * unusual are grey bars. The range that holds most games is a figure over the chart only:
 * marked on the curve as well, it was one thing too many to read.
 */
export function ScoreRangeChart({ range }: { range: FittedScoreRange }) {
  const { centre, spread, low, high, record } = range;
  const rows = new Map(range.scores.map((row) => [row.score, row]));
  const first = range.scores[0].score;
  const last = range.scores[range.scores.length - 1].score;

  // Half a score of room at each end, so the first and last bars are whole.
  const points: Point[] = [];
  for (let step = 0; step <= (last - first + 1) * STEPS; step++) {
    const x = first - 0.5 + step / STEPS;
    points.push({ x, curve: density(x, centre, spread) });
  }
  const peak = density(centre, centre, spread);
  const tallest = Math.max(peak, ...range.scores.map((row) => row.share + row.excluded_share));
  const ticks = roundTicks(first, last, 12).filter((tick) => tick >= first && tick <= last);

  return (
    <div
      className="h-48 w-full"
      role="img"
      aria-label={`Likely scores, from the last ${range.games} ranked games: most between ${low} and ${high}, typically ${Math.round(centre)}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 4, right: 12, bottom: 0, left: 12 }}>
          <XAxis
            dataKey="x"
            type="number"
            domain={[first - 0.5, last + 0.5]}
            ticks={ticks}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={AXIS_LINE}
            minTickGap={16}
          />
          {/* Room over the tallest thing for the record's label. */}
          <YAxis hide domain={[0, tallest * 1.2]} />
          {range.scores.map((row) =>
            row.share > 0 ? (
              <ReferenceArea
                key={row.score}
                x1={row.score - BAR / 2}
                x2={row.score + BAR / 2}
                y1={0}
                y2={row.share}
                fill="var(--accent)"
                fillOpacity={0.3}
                stroke="none"
              />
            ) : null,
          )}
          {range.scores.map((row) =>
            row.excluded_share > 0 ? (
              <ReferenceArea
                key={row.score}
                x1={row.score - BAR / 2}
                x2={row.score + BAR / 2}
                y1={row.share}
                y2={row.share + row.excluded_share}
                fill="var(--chart-grey)"
                fillOpacity={0.5}
                stroke="none"
              />
            ) : null,
          )}
          <ReferenceLine x={record} stroke="var(--muted)" strokeDasharray="3 3" label={<RecordLabel record={record} />} />
          <Tooltip
            content={<RangeTooltip rows={rows} last={last} games={range.games} />}
            cursor={{ stroke: "var(--muted)", strokeWidth: 1 }}
          />
          <Area
            dataKey="curve"
            stroke="var(--accent)"
            strokeWidth={LINE_WIDTH}
            fill="none"
            activeDot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
