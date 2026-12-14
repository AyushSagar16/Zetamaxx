"use client";

// Which members a group's chart draws, and the field that adds one. Kept apart from the chart
// itself (OverlayChart.tsx), which is loaded only when it is needed: nothing here uses the
// charting library, so the card's heading can show the field straight away.

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Input } from "@/components/ui/input";
import { displayName } from "@/components/UserLink";
import type { GroupSeries } from "@/lib/types";
import { cn } from "@/lib/utils";
import { MEMBER_COLORS } from "./theme";

export type ChartMember = GroupSeries["members"][number];
export type ShownMember = { member: ChartMember; color: string };

/** How many members the chart draws at once: enough to compare, few enough to read. */
const MAX_LINES = 5;
const COLORS = MEMBER_COLORS.slice(0, MAX_LINES);

/** The field that adds a member to the chart, for the card's heading beside its range control
 *  and shaped like it: type part of a name and pick from the list that opens under it (Enter
 *  takes the first). `candidates` are the members not yet drawn; while the chart is `full`, or
 *  everyone is on it, the field cannot be typed in and says why (read-only, not disabled, so it
 *  can still be reached and read out). The list is hand-made, like the friends page's search,
 *  because focus must stay in the field. */
export function AddMember({ candidates, full, onAdd }: { candidates: ChartMember[]; full: boolean; onAdd: (username: string) => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  // A press anywhere else closes the list.
  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [open]);

  const term = text.trim().replace(/^@/, "").toLowerCase();
  const matches = candidates.filter(
    ({ user }) => user.username.toLowerCase().includes(term) || (user.display_name ?? "").toLowerCase().includes(term),
  );
  const reason = full ? "Five at most" : candidates.length === 0 ? "Everyone added" : null;
  const off = reason !== null;
  const add = (username: string) => {
    onAdd(username);
    setText("");
  };

  return (
    <div
      ref={box}
      className="relative w-40 max-sm:flex-1"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open && !off) {
          event.preventDefault(); // keep what was typed; a search field would otherwise clear it
          setOpen(false);
          field.current?.focus();
        } else if (event.key === "Enter" && event.target === field.current && open && !off && matches.length > 0) {
          event.preventDefault();
          add(matches[0].user.username);
        }
      }}
    >
      <Input
        ref={field}
        type="search"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        // A press on a field that already has focus, after Escape closed the list, opens it again.
        onClick={() => setOpen(true)}
        readOnly={off}
        aria-disabled={off || undefined}
        title={full ? "Five members at most. Take one off the chart to add another." : off ? "Every member is on the chart." : undefined}
        placeholder={reason ?? "Add a member"}
        aria-label={off ? `Add a member to the chart: ${reason}` : "Add a member to the chart"}
        aria-controls={open && !off ? "chart-member-results" : undefined}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        // The ring is drawn inside the field's edge, so the field stays exactly as wide as the list.
        // As tall and as rounded as the segmented control beside it.
        className={cn(
          "h-8 rounded-lg px-2.5 text-xs -outline-offset-2 placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none",
          off ? "cursor-default bg-bg" : "hover:border-muted",
        )}
      />
      {open && !off && (
        <div
          id="chart-member-results"
          role="region"
          aria-label="Matching members"
          aria-live="polite"
          className="fade-in absolute inset-x-0 top-full z-10 mt-1 max-h-52 overflow-y-auto rounded-lg border border-border bg-surface p-1"
        >
          {matches.length === 0 ? (
            <p className="px-2 text-xs leading-7 text-muted">No results</p>
          ) : (
            <ul>
              {matches.map(({ user, before, points }, index) => (
                <li key={user.username}>
                  <button
                    type="button"
                    // The press must not take focus out of the field, so the next name can be typed at once.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => add(user.username)}
                    // The first is what Enter takes.
                    className={cn(
                      "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs transition-colors duration-150 hover:bg-bg",
                      index === 0 && "bg-bg",
                    )}
                  >
                    <Avatar user={user} size={20} />
                    <span className="min-w-0 flex-1 truncate">{displayName(user)}</span>
                    {before == null && points.length === 0 && <span className="shrink-0 text-muted">no games</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** The viewer's choice of members for the chart. It starts with the viewer alone (`me`), so
 *  nobody is on it that they did not put there. A member keeps their colour for as long as
 *  they stay on the chart. */
export function useChartMembers(members: ChartMember[], me: string) {
  // slots[i] is the username drawn in COLORS[i], or null when that colour is free.
  const [slots, setSlots] = useState<(string | null)[]>(() => COLORS.map((_, i) => (i === 0 ? me : null)));
  const change = (username: string, on: boolean) => {
    setSlots((current) => {
      const present = new Set(members.map((member) => member.user.username));
      const next = current.map((name) => (name !== null && present.has(name) ? name : null)); // drop members who left
      if (!on) return next.map((name) => (name === username ? null : name));
      if (!next.includes(username) && next.includes(null)) next[next.indexOf(null)] = username;
      return next;
    });
  };
  const shown: ShownMember[] = members
    .filter((member) => slots.includes(member.user.username))
    .map((member) => ({ member, color: COLORS[slots.indexOf(member.user.username)] }));
  return {
    shown,
    candidates: members.filter((member) => !slots.includes(member.user.username)),
    full: shown.length >= MAX_LINES,
    add: (username: string) => change(username, true),
    remove: (username: string) => change(username, false),
  };
}
