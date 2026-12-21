"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  DURATIONS,
  OP_LABELS,
  RANGE_MAX,
  RANGE_MIN,
  cloneSettings,
  type GameSettings,
  type Range,
} from "@/lib/settings";
import { cn } from "@/lib/utils";

/** What sits under each operation's name: ranges of its own (shared with the operation that
 *  reverses it), or a note naming the operation it reverses. */
export const ROWS = [
  { op: "add", sharedWith: "sub" },
  { op: "sub", reverses: "add" },
  { op: "mul", sharedWith: "div" },
  { op: "div", reverses: "mul" },
] as const;

/** A plus or a times sign drawn to one size and weight; the font's own two glyphs differ. */
export function SignIcon({ op }: { op: "add" | "mul" }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="mx-2.5 shrink-0 text-text sm:mx-3.5">
      <path d={op === "add" ? "M8 3v10M3 8h10" : "M4 4l8 8M12 4l-8 8"} />
    </svg>
  );
}

function rangeIsValid([lo, hi]: Range): boolean {
  return Number.isInteger(lo) && Number.isInteger(hi) && lo >= RANGE_MIN && hi <= RANGE_MAX && lo <= hi;
}

/** Ranges lock when neither operation that uses them is on. A mistake in them still blocks
 *  saving (the server checks every range), so it stays editable and marked. */
export function rangesLocked(row: (typeof ROWS)[number], settings: GameSettings): boolean {
  if (!("sharedWith" in row)) return false;
  const { a, b } = settings[row.op];
  return !settings.ops[row.op] && !settings.ops[row.sharedWith] && rangeIsValid(a) && rangeIsValid(b);
}

/** One range, written the way the problem reads: "( 2 to 100 )". Only the numbers have boxes.
 *  `bare` leaves the brackets out, where the fields should end at the edge of what they are in. */
export function RangeFields({
  label,
  value,
  disabled,
  bare = false,
  onChange,
}: {
  label: string;
  value: Range;
  disabled: boolean;
  bare?: boolean;
  onChange: (range: Range) => void;
}) {
  const invalid = !disabled && !rangeIsValid(value);
  const field = (index: 0 | 1, name: string) => (
    <Input
      type="number"
      inputMode="numeric"
      min={RANGE_MIN}
      max={RANGE_MAX}
      disabled={disabled}
      aria-label={`${label}, ${name}`}
      aria-invalid={invalid || undefined}
      value={Number.isNaN(value[index]) ? "" : value[index]}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const next: Range = [...value];
        next[index] = event.target.value === "" ? NaN : Number(event.target.value);
        onChange(next);
      }}
      // Small and quiet, a detail under the operation's name; wide enough for four digits.
      // No spinner arrows: they would not fit. A locked pair is dimmed by its row, not here.
      className="nums h-7 w-10 rounded-md px-0 text-center [appearance:textfield] hover:border-muted disabled:cursor-default disabled:opacity-100 aria-invalid:hover:border-danger sm:w-12 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
  return (
    // Close together, so the pair reads as one thing.
    <span className="inline-flex items-center gap-1.5">
      {!bare && (
        <span aria-hidden="true" className="-mr-0.5">
          (
        </span>
      )}
      {field(0, "from")}
      <span aria-hidden="true" className="text-xs">
        to
      </span>
      {field(1, "to")}
      {!bare && (
        <span aria-hidden="true" className="-ml-0.5">
          )
        </span>
      )}
    </span>
  );
}

/** A checkbox with its name beside it, as one label. */
export const CHECK_LABEL = "mb-0 flex w-fit items-center gap-2.5 text-sm font-medium text-text";

/** A game's settings, to be edited: its duration, the operations and their number ranges. The
 *  settings window's form; a Versus game's page lays the same parts out itself (ChallengeSettings). What is typed can be invalid for
 *  a moment; whoever uses this checks it (`validateSettings`) and says what is wrong. */
export function SettingsFields({ settings: draft, onChange }: { settings: GameSettings; onChange: (next: GameSettings) => void }) {
  const update = (change: (next: GameSettings) => void) => {
    const next = cloneSettings(draft);
    change(next);
    onChange(next);
  };

  return (
    <>
      <p id="settings-duration" className="mb-2 text-xs text-muted">
        Duration
      </p>
      {/* One of them is always chosen: pressing the chosen one again changes nothing. */}
      <ToggleGroup
        aria-labelledby="settings-duration"
        value={[String(draft.duration)]}
        onValueChange={(chosen) => {
          const duration = DURATIONS.find((each) => String(each) === chosen[0]);
          if (duration !== undefined) update((next) => (next.duration = duration));
        }}
        variant="joined"
      >
        {DURATIONS.map((duration) => (
          <Toggle key={duration} value={String(duration)} variant="joined" size="fill">
            {duration}s
          </Toggle>
        ))}
      </ToggleGroup>

      <p id="settings-operations" className="mb-2.5 mt-6 text-xs text-muted">
        Operations
      </p>
      <ul aria-labelledby="settings-operations" className="space-y-5">
        {ROWS.map((row) => {
          const on = draft.ops[row.op];
          const locked = rangesLocked(row, draft);
          return (
            <li key={row.op}>
              <Label className={CHECK_LABEL}>
                <Checkbox checked={on} onCheckedChange={(checked) => update((next) => (next.ops[row.op] = checked))} />
                {OP_LABELS[row.op]}
              </Label>
              {/* The line under the name starts where the name does, not at the checkbox. */}
              {"reverses" in row ? (
                <p className={cn("mt-1.5 pl-7 text-xs text-muted transition-opacity duration-150", !on && "opacity-50")}>
                  {OP_LABELS[row.reverses]} problems in reverse
                </p>
              ) : (
                <div className={cn("mt-1.5 flex flex-wrap items-center gap-y-1.5 pl-7 text-sm text-muted transition-opacity duration-150", locked && "opacity-50")}>
                  <RangeFields
                    label={`${OP_LABELS[row.op]}, first number`}
                    value={draft[row.op].a}
                    disabled={locked}
                    onChange={(range) => update((next) => (next[row.op].a = range))}
                  />
                  <SignIcon op={row.op} />
                  <RangeFields
                    label={`${OP_LABELS[row.op]}, second number`}
                    value={draft[row.op].b}
                    disabled={locked}
                    onChange={(range) => update((next) => (next[row.op].b = range))}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
