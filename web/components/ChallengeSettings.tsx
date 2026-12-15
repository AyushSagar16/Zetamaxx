"use client";

import { CHECK_LABEL, RangeFields, ROWS, SignIcon, rangesLocked } from "@/components/SettingsFields";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { DURATIONS, OP_LABELS, cloneSettings, settingsSummary, type GameSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

/** A part of the page: its name in the left column, what it is about in the right. A rule over
 *  it is all that sets it apart; on a phone the name sits above. */
export const SECTION = "grid gap-x-8 gap-y-3 border-t border-border py-6 sm:grid-cols-[5rem_1fr]";

/** A 1v1's settings, laid out on the page itself. The time is picked from a row of numbers the
 *  size of the game's own, and each operation is a line with its ranges beside it. The settings
 *  window (SettingsFields) has the same choices in less room. */
export function ChallengeSettings({ settings, onChange }: { settings: GameSettings; onChange: (next: GameSettings) => void }) {
  const update = (change: (next: GameSettings) => void) => {
    const next = cloneSettings(settings);
    change(next);
    onChange(next);
  };
  return (
    <>
      <div role="radiogroup" aria-labelledby="challenge-time" className={cn(SECTION, "sm:items-baseline")}>
        <h2 id="challenge-time" className="text-sm text-muted">
          Time
        </h2>
        <div className="flex items-baseline gap-5 sm:gap-7">
          {DURATIONS.map((duration) => (
            <label
              key={duration}
              className="nums relative cursor-pointer rounded text-[32px] font-medium leading-tight text-muted/60 transition-colors duration-150 hover:text-text has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-4 sm:text-[40px]"
            >
              <input
                type="radio"
                name="duration"
                className="sr-only"
                checked={settings.duration === duration}
                onChange={() => update((next) => (next.duration = duration))}
                aria-label={`${duration} seconds`}
              />
              {duration}
            </label>
          ))}
          <span aria-hidden="true" className="-ml-2 text-sm text-muted sm:-ml-3">
            seconds
          </span>
        </div>
      </div>

      <div role="group" aria-labelledby="challenge-problems" className={SECTION}>
        <h2 id="challenge-problems" className="text-sm leading-7 text-muted">
          Problems
        </h2>
        <ul className="space-y-4">
          {ROWS.map((row) => {
            const on = settings.ops[row.op];
            const locked = rangesLocked(row, settings);
            return (
              // As tall as the number fields whether it has them or not, so the lines are evenly spaced.
              <li key={row.op} className="grid items-center gap-x-6 gap-y-1.5 sm:min-h-7 sm:grid-cols-[9rem_1fr]">
                <Label className={CHECK_LABEL}>
                  <Checkbox checked={on} onCheckedChange={(checked) => update((next) => (next.ops[row.op] = checked))} />
                  {OP_LABELS[row.op]}
                </Label>
                {"reverses" in row ? (
                  <p className={cn("text-sm text-muted transition-opacity duration-150 max-sm:pl-7", !on && "opacity-50")}>
                    {OP_LABELS[row.reverses]} in reverse
                  </p>
                ) : (
                  <div className={cn("flex flex-wrap items-center gap-y-1.5 text-sm text-muted transition-opacity duration-150 max-sm:pl-7", locked && "opacity-50")}>
                    <RangeFields
                      label={`${OP_LABELS[row.op]}, first number`}
                      value={settings[row.op].a}
                      disabled={locked}
                      onChange={(range) => update((next) => (next[row.op].a = range))}
                    />
                    <SignIcon op={row.op} />
                    <RangeFields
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
