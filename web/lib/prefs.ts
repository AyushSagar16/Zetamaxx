"use client";

// The settings the next game uses. Kept in localStorage so guests have them
// too; the server validates whatever is sent to /api/games/start, and a game
// is ranked exactly when its settings are the standard ones.

import { useSyncExternalStore } from "react";
import { OPS, STANDARD, cloneSettings, parseSettings, type GameSettings, type Op } from "./settings";

const KEY = "zetamaxx.settings";
// How the game screen looks, not what the game is: kept apart from the settings, which go to the server.
const CLASSIC_KEY = "zetamaxx.classic";
// Whether the score and the clock are kept out of sight in the game's top bar: also a matter of
// looks only.
const HIDE_SCORE_KEY = "zetamaxx.hideScore";
const HIDE_TIMER_KEY = "zetamaxx.hideTimer";
// The settings of the last challenge made, where the next one starts from. Apart from the game's own.
const CHALLENGE_KEY = "zetamaxx.challenge";
// The operations switched off on the training page, one key for each. Apart from the game's own too.
const TRAINING_OFF_KEY = "zetamaxx.trainingOff.";
const CHANGED = "zetamaxx:settings";

let cachedRaw: string | null | undefined;
let cachedSettings: GameSettings = STANDARD;
// The choice, when the browser would not store it: it then lasts until the page is reloaded.
let unstored: GameSettings | null = null;
const unstoredFlags: Record<string, boolean> = {};

function parse(raw: string | null): GameSettings {
  if (!raw) return STANDARD;
  try {
    return parseSettings(JSON.parse(raw)) ?? STANDARD;
  } catch {
    return STANDARD; // not JSON
  }
}

/** The stored settings, read straight from this browser (not for use during server rendering). */
export function readSettings(): GameSettings {
  if (unstored) return unstored;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: use the standard settings.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSettings = parse(raw);
  }
  return cachedSettings;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

export function useSettings(): GameSettings {
  return useSyncExternalStore(subscribe, readSettings, () => STANDARD);
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    unstored = null;
  } catch {
    unstored = cloneSettings(settings); // storage blocked: kept for this visit only
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** A yes-or-no choice kept under its own key: there when it is "1", absent otherwise. */
function readFlag(key: string): boolean {
  if (key in unstoredFlags) return unstoredFlags[key];
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function saveFlag(key: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
    delete unstoredFlags[key];
  } catch {
    unstoredFlags[key] = on; // storage blocked: kept for this visit only
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Whether the game screen uses the plain classic layout. */
export function readClassic(): boolean {
  return readFlag(CLASSIC_KEY);
}

export function useClassic(): boolean {
  return useSyncExternalStore(subscribe, readClassic, () => false);
}

export function saveClassic(on: boolean): void {
  saveFlag(CLASSIC_KEY, on);
}

function useFlag(key: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => readFlag(key),
    () => false,
  );
}

/** Whether the score is out of sight in the game's top bar. */
export function useHideScore(): boolean {
  return useFlag(HIDE_SCORE_KEY);
}

export function saveHideScore(on: boolean): void {
  saveFlag(HIDE_SCORE_KEY, on);
}

/** Whether the clock is out of sight there. */
export function useHideTimer(): boolean {
  return useFlag(HIDE_TIMER_KEY);
}

export function saveHideTimer(on: boolean): void {
  saveFlag(HIDE_TIMER_KEY, on);
}

/** What the page that makes a challenge opens with: the last one's settings, or the standard ones. */
export function readChallengeSettings(): GameSettings {
  try {
    return parse(localStorage.getItem(CHALLENGE_KEY));
  } catch {
    return STANDARD;
  }
}

export function saveChallengeSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(CHALLENGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage blocked: the next one starts from the standard settings.
  }
}

/** The operations chosen on the training page: all of them until one is switched off. */
export function useTrainingOps(): Op[] {
  const chosen = useSyncExternalStore(
    subscribe,
    () => OPS.filter((op) => !readFlag(TRAINING_OFF_KEY + op)).join(),
    () => OPS.join(),
  );
  return OPS.filter((op) => chosen.split(",").includes(op));
}

export function saveTrainingOp(op: Op, on: boolean): void {
  saveFlag(TRAINING_OFF_KEY + op, !on);
}
