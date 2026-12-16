import { useEffect, useRef } from "react";
import { useSettingsOpen } from "./settingsDialog";

/** Gives a page's main button the focus, so that Enter presses it: when the button appears, when
 *  the page is come back to (a page that was left stays mounted, so `autoFocus` would not do it),
 *  and when the settings window closes. The page is not scrolled to it. */
export function useActionFocus() {
  const ref = useRef<HTMLButtonElement>(null);
  const settingsOpen = useSettingsOpen();
  useEffect(() => {
    // Not at once: the window hands the focus back to the button that opened it.
    if (!settingsOpen) queueMicrotask(() => ref.current?.focus({ preventScroll: true }));
  }, [settingsOpen]);
  return ref;
}
