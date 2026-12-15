"use client";

import { CHECK_LABEL, RangeFields, ROWS, SignIcon, rangesLocked } from "@/components/SettingsFields";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { DURATIONS, OP_LABELS, cloneSettings, settingsSummary, type GameSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

/** A 1v1's settings, laid out on the page itself, every line of it running from the column's left
 *  edge to its right. The time is picked from a row of numbers the size of the game's own,
 *  and each operation is a line, its name at one end and its ranges at the other. The
 *  settings window (SettingsFields) has the same choices in less room. */
export function ChallengeSettings({ settings, onChange }: { settings: GameSettings; onChange: (next: GameSettings) => void }) {
  const update = (change: (next: GameSettings) => void) => {
    const next = cloneSettings(settings);
    change(next);
    onChange(next);
  };
  return (
    <>
      <div role="radiogroup" aria-labelledby="challenge-time">
        <h2 id="challenge-time" className="text-sm text-muted">
          Seconds
        </h2>
        {/* The first number starts at the left edge and the last ends at the right. */}
        <div className="mt-2 flex items-baseline justify-between">
          {DURATIONS.map((duration) => (
            <label
              key={duration}
              className="nums relative cursor-pointer rounded text-[40px] font-medium leading-tight text-muted/60 transition-colors duration-150 hover:text-text has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-4 sm:text-5xl"
            >
              <input
                type="radio"
                name="duration"
                className="sr-only"
                checked={settings.duration === duration}
                onChange={() => update((next) => (next.duration = duration))}
              />
              {duration}
            </label>
          ))}
        </div>
      </div>

      <div role="group" aria-labelledby="challenge-problems" className="mt-10">
        <h2 id="challenge-problems" className="text-sm text-muted">
          Problems
        </h2>
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {ROWS.map((row) => {
            const on = settings.ops[row.op];
            const locked = rangesLocked(row, settings);
            const reversed = "reverses" in row;
            return (
              // One height for every line. On a phone the ranges do not fit beside the name and go under it.
              <li key={row.op} className={cn("flex min-h-13 justify-between gap-x-4 gap-y-2 py-3", reversed ? "items-center" : "flex-col sm:flex-row sm:items-center")}>
                <Label className={CHECK_LABEL}>
                  <Checkbox checked={on} onCheckedChange={(checked) => update((next) => (next.ops[row.op] = checked))} />
                  {OP_LABELS[row.op]}
                </Label>
                {reversed ? (
                  <p className={cn("text-sm text-muted transition-opacity duration-150", !on && "opacity-50")}>{OP_LABELS[row.reverses]} in reverse</p>
                ) : (
                  <div className={cn("flex items-center text-sm text-muted transition-opacity duration-150 max-sm:pl-7", locked && "opacity-50")}>
                    <RangeFields
                      bare
                      label={`${OP_LABELS[row.op]}, first number`}
                      value={settings[row.op].a}
                      disabled={locked}
                      onChange={(range) => update((next) => (next[row.op].a = range))}
                    />
                    <SignIcon op={row.op} />
                    <RangeFields
                      bare
                      label={`${OP_LABELS[row.op]}, second number`}
                      value={settings[row.op].b}
                      disabled={locked}
                      onChange={(range) => update((next) => (next[row.op].b = range))}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

/** The same settings once they are fixed, to be read at a glance: the time as large as the game
 *  writes it, and under it a line for each pair of operations with their ranges. */
export function ChallengeTerms({ settings, className }: { settings: GameSettings; className?: string }) {
  const { seconds, rows } = settingsSummary(settings);
  return (
    <div className={cn("text-center", className)}>
      <p className="text-sm text-muted">
        <span className="nums text-[32px] font-medium leading-tight text-text">{seconds}</span> seconds
      </p>
      <ul className="nums mt-2 space-y-1 text-sm">
        {rows.map((row) => (
          <li key={row.signs}>
            <span className="mr-2 text-accent-ink">{row.signs}</span>
            {row.a} <span className="text-muted">and</span> {row.b}
          </li>
        ))}
      </ul>
    </div>
  );
}
