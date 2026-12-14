"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { DARK_QUERY, THEME_KEY, type Theme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

const CHANGED = "zetamaxx:theme";
// The choice, when the browser would not store it: it then lasts until the page is reloaded.
let unstored: Theme | null = null;

/** The player's choice if they have made one, otherwise the device's. */
function readTheme(): Theme {
  if (unstored) return unstored;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    // Storage blocked: the device's.
  }
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
    unstored = null;
  } catch {
    unstored = theme;
  }
  window.dispatchEvent(new Event(CHANGED));
}

// A change in another tab, a press here, or the device itself going dark or light.
function subscribe(onChange: () => void): () => void {
  const device = window.matchMedia(DARK_QUERY);
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  device.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
    device.removeEventListener("change", onChange);
  };
}

/** Whether classic mode's game page is up (`data-classic` on <html>, set by the game): that
 *  page is always light, whatever the theme. */
function classicUp(): boolean {
  return "classic" in document.documentElement.dataset;
}

function watchClassic(onChange: () => void): () => void {
  const watcher = new MutationObserver(onChange);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-classic"] });
  return () => watcher.disconnect();
}

function SunIcon({ className }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.75v2M12 19.25v2M2.75 12h2M19.25 12h2M5.46 5.46l1.42 1.42M17.12 17.12l1.42 1.42M5.46 18.54l1.42-1.42M17.12 6.88l1.42-1.42" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M20.25 14.2A8.25 8.25 0 0 1 9.8 3.75a8.25 8.25 0 1 0 10.45 10.45Z" />
    </svg>
  );
}

// The two sides of the icon, as in components/HideToggle.tsx: which one shows is its opacity,
// switched 20 ms into the turn, when it is edge-on (not `backface-visibility`, which Firefox
// does not apply to what is inside).
const FACE = "col-start-1 row-start-1 transition-opacity duration-0 delay-[20ms] motion-reduce:transition-none";

/** The header's light and dark switch. It shows the theme the page is in: the sun in the light,
 *  the moon in the dark. Under a pointer, or with keyboard focus, it turns over (150 ms, about
 *  the horizontal axis, like the score's and the clock's switches) to the other one, which is
 *  what a press brings. Just pressed, with the pointer still on it, it stays on the new theme's
 *  icon until the pointer leaves and returns.
 *
 *  Which icon is on which side is decided in CSS from <html>'s `data-theme`, which the script
 *  in <head> has set before the first paint, so the server (which cannot know the theme) draws
 *  both and nothing flickers.
 *
 *  On classic mode's game page, which stays light whatever the theme, the switch still shows
 *  and changes the player's choice; a press for dark there says in a toast that it is the
 *  other pages that have gone dark. */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, (): Theme => "light");
  // Keeps <html> in step when the theme changes after the page has loaded.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const classic = useSyncExternalStore(watchClassic, classicUp, () => false);
  const [pressed, setPressed] = useState(false);
  const turns = !pressed;
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = `Switch to ${next} mode`;
  const press = () => {
    saveTheme(next);
    setPressed(true);
    if (classic && next === "dark") toast("Dark mode is on for the other pages. In Yadu mode the game screen is always light.");
  };
  return (
    <Button variant="ghost" size="icon" onClick={press} onPointerLeave={() => setPressed(false)} aria-label={label} title={label} className="group h-9 w-9 perspective-[6rem]">
      <span className={cn("grid transition-transform duration-150 motion-reduce:transition-none", turns && "group-hover:rotate-x-180 group-focus-visible:rotate-x-180")}>
        {/* This side: the theme the page is in. */}
        <span className={cn(FACE, turns && "group-hover:opacity-0 group-focus-visible:opacity-0")}>
          <SunIcon className="chosen-dark:hidden" />
          <MoonIcon className="hidden chosen-dark:block" />
        </span>
        {/* The far side: the other one, drawn upside down to be the right way up once turned. */}
        <span className={cn(FACE, "-scale-y-100 opacity-0", turns && "group-hover:opacity-100 group-focus-visible:opacity-100")}>
          <MoonIcon className="chosen-dark:hidden" />
          <SunIcon className="hidden chosen-dark:block" />
        </span>
      </span>
    </Button>
  );
}
