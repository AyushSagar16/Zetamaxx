"use client";

import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { readClassic, readSettings, saveClassic, saveSettings } from "@/lib/prefs";
import { setSettingsOpen, useSettingsOpen } from "@/lib/settingsDialog";
import { STANDARD, cloneSettings, isStandard, validateSettings } from "@/lib/settings";
import { CrownIcon } from "./BestBadge";
import { CHECK_LABEL, SettingsFields } from "./SettingsFields";
import { useToast } from "./Toasts";

function SettingsForm() {
  const toast = useToast();
  const saveButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(() => cloneSettings(readSettings()));
  // How the game screen looks. Not part of the game's settings, so it never makes a game custom.
  const [classic, setClassic] = useState(readClassic);
  const problem = validateSettings(draft);
  const ranked = isStandard(draft);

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
        <SettingsFields settings={draft} onChange={setDraft} />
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
