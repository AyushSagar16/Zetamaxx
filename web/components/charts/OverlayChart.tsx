"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CloseIcon } from "@/components/ui/icons";
import { displayName } from "@/components/UserLink";
import { dayNumber, fromDayNumber } from "@/lib/dates";
import { formatLocalDate } from "@/lib/format";
import { recordDays, type RecordDay } from "@/lib/groups";
import type { GroupSeries } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { ChartMember, ShownMember } from "./ChartMembers";
import { AXIS_LINE, AXIS_TICK, LINE_WIDTH, TOOLTIP_BOX } from "./theme";

/** A day of the chart, placed along the axis by its day number. */
type Row = RecordDay & { day: number };

/** The group's own line is grey, as an average is on a profile's chart, so that colour always
 *  means a member. */
const GROUP_AVG = "#9a9a9a";

/** A short piece of a line, for the tooltip and the legend. */
function Stroke({ color }: { color: string }) {
  return <span className="inline-block h-0.5 w-3" style={{ backgroundColor: color }} />;
}

function OverlayTooltip({ active, payload, shown }: { active?: boolean; payload?: readonly { payload: Row }[]; shown: ShownMember[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const lines = shown
    .filter(({ member }) => row.records[member.user.username] !== undefined)
    .sort((x, y) => row.records[y.member.user.username] - row.records[x.member.user.username]);
  return (
    <div className={TOOLTIP_BOX}>
      <p className="mb-1 text-muted">{formatLocalDate(fromDayNumber(row.day), true)}</p>
      {lines.map(({ member, color }) => (
        <p key={member.user.username} className="flex items-center gap-2">
          <Stroke color={color} />
          <strong className="nums font-medium">{row.records[member.user.username]}</strong>
          <span className="text-muted">{displayName(member.user)}</span>
        </p>
      ))}
      {row.avg != null && (
        <p className="flex items-center gap-2">
          <Stroke color={GROUP_AVG} />
          <strong className="nums font-medium">{row.avg.toFixed(1)}</strong>
          <span className="text-muted">group average</span>
        </p>
      )}
    </div>
  );
}

/** Records over time: how each member's record (ranked games) stood on each day of the range,
 *  as a line that steps up on the day it was beaten and is level otherwise, so days nobody
 *  played leave no dip. One grey line is the group as a whole and is always there: the average
 *  of every member's record. Over it, a line each for the members in `shown` (up to five, chosen
 *  by the viewer: see ChartMembers.tsx), each with a chip under the chart whose cross takes
 *  them off. */
export function OverlayChart({ data, shown, onRemove }: { data: GroupSeries; shown: ShownMember[]; onRemove: (username: string) => void }) {
  const rows: Row[] = recordDays(data).map((day) => ({ ...day, day: dayNumber(day.date) }));
  /** Whether a member has a record by the end of the range. */
  const hasRecord = (member: ChartMember) => rows.at(-1)?.records[member.user.username] !== undefined;
  const nobody = rows.every((row) => row.avg == null);
  /** A line through one day only (a first record made on the range's last day) has no length to
   *  draw, so that day gets a dot. */
  const lone = (defined: (row: Row) => boolean, color: string) =>
    rows.filter(defined).length === 1 ? { r: 3, fill: color, stroke: color, strokeWidth: 0 } : false;

  return (
    <div>
      {nobody ? (
        <p className="flex h-64 items-center justify-center text-sm text-muted">Nobody in the group has played a ranked game yet.</p>
      ) : (
        <div className="h-64 w-full" role="img" aria-label="The record of each selected member over time, with the average of every member's record">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
              <XAxis
                dataKey="day"
                type="number"
                domain={["dataMin", "dataMax"]}
                allowDecimals={false}
                tickFormatter={(day) => formatLocalDate(fromDayNumber(Number(day)))}
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={AXIS_LINE}
                tickCount={6}
                minTickGap={32}
              />
              <YAxis
                domain={["auto", "auto"]}
                allowDecimals={false}
                tick={{ ...AXIS_TICK, fontFamily: "var(--font-mono)" }}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip content={<OverlayTooltip shown={shown} />} cursor={{ stroke: "var(--muted)", strokeWidth: 1 }} />
              <Line
                // A step: a record holds until the day it is beaten.
                type="stepAfter"
                dataKey={(row: Row) => row.avg ?? undefined}
                name="Group average"
                stroke={GROUP_AVG}
                strokeWidth={LINE_WIDTH}
                dot={lone((row) => row.avg != null, GROUP_AVG)}
                activeDot={shown.length === 0 ? { r: 4, fill: GROUP_AVG, stroke: "var(--surface)", strokeWidth: 2 } : false}
                isAnimationActive={false}
              />
              {/* Members last, so their lines lie over the group's where the two meet. */}
              {shown.map(({ member, color }) => (
                <Line
                  key={member.user.username}
                  // A function, not a key string: usernames may contain dots, which a key path would split on.
                  type="stepAfter"
                  dataKey={(row: Row) => row.records[member.user.username]}
                  name={member.user.username}
                  stroke={color}
                  strokeWidth={LINE_WIDTH}
                  dot={lone((row) => row.records[member.user.username] !== undefined, color)}
                  activeDot={{ r: 4, fill: color, stroke: "var(--surface)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <ScrollRow>
        {/* The group's own line: a legend, not a chip, since it cannot be taken off. */}
        <span className="mr-2 flex h-7 shrink-0 items-center gap-1.5 text-xs text-muted">
          <Stroke color={GROUP_AVG} /> Group average
        </span>
        <ul role="list" className="contents" aria-label="Members shown in the chart">
          {shown.map(({ member, color }) => (
            <li key={member.user.username} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface pl-2.5 pr-1 text-xs">
              <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              {displayName(member.user)}
              {!hasRecord(member) && <span className="text-muted">(no games)</span>}
              <button
                type="button"
                aria-label={`Take ${displayName(member.user)} off the chart`}
                title="Remove"
                onClick={() => onRemove(member.user.username)}
                className="flex h-5 w-5 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-border/40 hover:text-text pointer-coarse:h-6 pointer-coarse:w-6"
              >
                <CloseIcon className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      </ScrollRow>
    </div>
  );
}

/** The card's own colour thinning out over one end of the row: there is more that way. */
const FADE = "pointer-events-none absolute inset-y-0 w-10 from-surface to-transparent transition-opacity duration-150 motion-reduce:transition-none";

/** One line, whatever is on it: with more than fits it scrolls sideways, never wraps onto a
 *  second. There is no scrollbar; as in the feeds (GameFeed.tsx), what is on the line fades out
 *  towards an end that is out of sight, which a marker at each end reports. */
function ScrollRow({ children }: { children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLSpanElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const [inSight, setInSight] = useState({ start: true, end: true });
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
  }, []);
  // Each marker is a pixel wide and drawn back over the gap beside it, so it takes no room.
  const marker = "w-px shrink-0 self-stretch";
  return (
    <div className="relative -mx-1 -mb-1 mt-2">
      {/* The padding is room for a focus ring, which the scrolling would otherwise clip. */}
      <div ref={scroller} className="flex items-center gap-2 overflow-x-auto whitespace-nowrap p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span ref={start} aria-hidden="true" className={cn(marker, "-mr-2")} />
        {children}
        <span ref={end} aria-hidden="true" className={cn(marker, "-ml-2")} />
      </div>
      <div aria-hidden="true" className={cn(FADE, "left-0 bg-linear-to-r", inSight.start && "opacity-0")} />
      <div aria-hidden="true" className={cn(FADE, "right-0 bg-linear-to-l", inSight.end && "opacity-0")} />
    </div>
  );
}
