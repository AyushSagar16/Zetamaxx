"use client";

import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { readClassic, readSettings, saveClassic, saveSettings } from "@/lib/prefs";
import { setSettingsOpen, useSettingsOpen } from "@/lib/settingsDialog";
import { cn } from "@/lib/utils";
import {
  DURATIONS,
  OP_LABELS,
  RANGE_MAX,
  RANGE_MIN,
  STANDARD,
  cloneSettings,
  isStandard,
  validateSettings,
  type GameSettings,
  type Range,
} from "@/lib/settings";
import { CrownIcon } from "./BestBadge";
import { useToast } from "./Toasts";

/** What sits under each operation's name: ranges of its own (shared with the operation that
 *  reverses it), or a note naming the operation it reverses. */
const ROWS = [
  { op: "add", sharedWith: "sub" },
  { op: "sub", reverses: "add" },
  { op: "mul", sharedWith: "div" },
  { op: "div", reverses: "mul" },
] as const;

/** A plus or a times sign drawn to one size and weight; the font's own two glyphs differ. */
function SignIcon({ op }: { op: "add" | "mul" }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="mx-2.5 shrink-0 text-text sm:mx-3.5">
      <path d={op === "add" ? "M8 3v10M3 8h10" : "M4 4l8 8M12 4l-8 8"} />
    </svg>
  );
}

function rangeIsValid([lo, hi]: Range): boolean {
  return Number.isInteger(lo) && Number.isInteger(hi) && lo >= RANGE_MIN && hi <= RANGE_MAX && lo <= hi;
}

/** One range, written the way the problem reads: "( 2 to 100 )". Only the numbers have boxes. */
function RangeFields({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: Range;
  disabled: boolean;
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
      <span aria-hidden="true" className="-mr-0.5">
        (
      </span>
      {field(0, "from")}
      <span aria-hidden="true" className="text-xs">
        to
      </span>
      {field(1, "to")}
      <span aria-hidden="true" className="-ml-0.5">
        )
      </span>
    </span>
  );
}

/** A checkbox with its name beside it, as one label. */
const CHECK_LABEL = "mb-0 flex w-fit items-center gap-2.5 text-sm font-medium text-text";

function SettingsForm() {
  const toast = useToast();
  const saveButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(() => cloneSettings(readSettings()));
  // How the game screen looks. Not part of the game's settings, so it never makes a game custom.
  const [classic, setClassic] = useState(readClassic);
  const problem = validateSettings(draft);
  const ranked = isStandard(draft);
  const update = (change: (next: GameSettings) => void) => {
    const next = cloneSettings(draft);
    change(next);
    setDraft(next);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (problem) return;
        saveSettings(draft);
        saveClassic(classic);
        // On the game screen the new game is the confirmation; anywhere else, say so.
        if (window.location.pathname !== "/") toast("Saved for your next game");
        setSettingsOpen(false, true);
      }}
    >
      {/* As tall as the close button beside it reaches, so the list below starts clear of it. */}
      <DialogHeader className="min-h-[30px] content-start">
        <DialogTitle>Game settings</DialogTitle>
        {/* What these settings make, changing as they are edited. A filled chip with no border,
            so it does not pass for a control; hovering it says why. */}
        <Badge variant={ranked ? "tint" : "quiet"} role="status" data-testid="settings-status" title="Ranked games use the default settings">
          {ranked && <CrownIcon />}
          {ranked ? "Ranked" : "Custom"}
        </Badge>
      </DialogHeader>

      {/* One list, top to bottom. Space does the grouping: there are no rules, and only the
          number fields and the duration control have boxes. */}
      <div className="pt-5">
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
            // Ranges lock when neither operation that uses them is on. A mistake in them still
            // blocks saving (the server checks every range), so it stays editable and marked.
            const locked =
              "sharedWith" in row && !on && !draft.ops[row.sharedWith] && rangeIsValid(draft[row.op].a) && rangeIsValid(draft[row.op].b);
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
        <p className="mb-2.5 mt-5 text-xs text-muted">Display</p>
        <Label className={CHECK_LABEL}>
          <Checkbox checked={classic} onCheckedChange={setClassic} />
          Yadu mode
        </Label>
        <p className="mt-1.5 pl-7 text-xs text-muted">Zetamac game screen - you&apos;re welcome Yadu</p>

        {/* A mistake in the form shows on this line, under everything and just above the buttons.
            The line is always there, one line tall even when empty, so nothing moves. */}
        <p role="alert" className="mt-3 min-h-5 text-sm text-danger">
          {problem && (
            <span key={problem} className="label-in block">
              {problem}
            </span>
          )}
        </p>
      </div>

      <DialogFooter>
        {/* Only there when there is something to reset. */}
        {!ranked && (
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              setDraft(cloneSettings(STANDARD));
              // This button is about to go, so focus moves on to Save (once it can take it:
              // a mistake in the form had it disabled). Two frames on: when the focused control
              // goes, the window takes focus itself for the next frame (Base UI), and would win.
              requestAnimationFrame(() => requestAnimationFrame(() => saveButton.current?.focus()));
            }}
            // At the far left, under the list: a separate action from closing the window, and quieter.
            className="mr-auto px-0 text-xs"
          >
            Reset to ranked
          </Button>
        )}
        {/* Kept together, so on a very narrow screen they move to the next line as a pair. */}
        <span className="flex gap-2">
          <DialogClose render={<Button size="sm" className="hover:bg-bg" />}>Cancel</DialogClose>
          <Button ref={saveButton} size="sm" type="submit" variant="primary" disabled={!!problem}>
            Save
          </Button>
        </span>
      </DialogFooter>
    </form>
  );
}

/** The game settings window: the duration, the operations and the number ranges, with a chip
 *  saying whether those settings make a ranked game or a custom one. Opened from the header
 *  (lib/settingsDialog.ts). Guests can use it too.
 *
 *  Escape, the cross, Cancel and a press on the dimmed page (one that both starts and ends
 *  there, so a drag out of a field does not count) all close it without saving. */
export function SettingsDialog() {
  const open = useSettingsOpen();
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => setSettingsOpen(next)}>
      <DialogContent
        ref={popup}
        // The cross takes focus first, as the window's first control would; it is drawn last.
        initialFocus={() => popup.current?.querySelector<HTMLElement>('[aria-label="Close"]') ?? true}
      >
        {/* Mounted only while open, so it always starts from what is saved. */}
        <SettingsForm />
      </DialogContent>
    </Dialog>
  );
}
