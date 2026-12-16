// Display helpers. Dates and times from the API are already in the player's
// local time and arrive as plain strings; they are formatted as text and never
// passed to `new Date()` (which would treat "YYYY-MM-DD" as UTC midnight).
//
// The exception is a moment in UTC (a game's `finished_at`, a request's
// `requested_at`), used on the friends page, where the viewer's own clock
// matters: "2 hours ago", or the time a friend's game ended where the viewer is.
// Those are full timestamps, which `new Date()` reads correctly.

import { dayNumber } from "./dates";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 1520 -> "1.52s" */
export function formatMs(ms: number | null | undefined): string {
  return ms == null ? "–" : `${(ms / 1000).toFixed(2)}s`;
}

/** How long something took, to the second: 45_200 -> "45s", 200_000 -> "3m 20s". */
export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/** "2026-11-24" -> "Nov 24" (or "Nov 24, 2026" with the year). */
export function formatLocalDate(localDate: string, withYear = false): string {
  const [year, month, day] = localDate.split("-").map(Number);
  const base = `${MONTHS[month - 1]} ${day}`;
  return withYear ? `${base}, ${year}` : base;
}

/** "2026-11-24T22:41:05" -> "10:41 PM", exactly as the player experienced it. */
export function formatLocalTime(localDateTime: string): string {
  const [hour, minute] = localDateTime.slice(11, 16).split(":").map(Number);
  const suffix = hour < 12 ? "AM" : "PM";
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** "2026-11-24T22:41:05" -> "Nov 24, 10:41 PM" */
export function formatLocalDateTime(localDateTime: string): string {
  return `${formatLocalDate(localDateTime.slice(0, 10))}, ${formatLocalTime(localDateTime)}`;
}

/** When a game in a player's history was played, against `today` (the player's own date now,
 *  from the API): "Today at 10:41 PM", "Yesterday at 10:41 PM", then "Nov 24, 10:41 PM", with
 *  the year once it is not this one. */
export function formatGameTime(localDateTime: string, today: string): string {
  const date = localDateTime.slice(0, 10);
  const time = formatLocalTime(localDateTime);
  const daysAgo = dayNumber(today) - dayNumber(date);
  if (daysAgo === 0) return `Today at ${time}`;
  if (daysAgo === 1) return `Yesterday at ${time}`;
  return `${formatLocalDate(date, date.slice(0, 4) !== today.slice(0, 4))}, ${time}`;
}

export function formatScore(value: number | null | undefined, digits = 0): string {
  return value == null ? "–" : value.toFixed(digits);
}

/** A chance from 0 to 1 as a whole percentage. The ends are never "0%" or "100%": a curve
 *  rules nothing out. */
export function formatChance(chance: number): string {
  if (chance < 0.005) return "<1%";
  if (chance > 0.995) return ">99%";
  return `${Math.round(chance * 100)}%`;
}

export function signed(value: number, digits = 1): string {
  const text = Math.abs(value).toFixed(digits);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/** A UTC moment as wall-clock time where the viewer is: "2026-11-25T03:41:05Z" -> "2026-11-24T22:41:05". */
export function viewerLocal(moment: string): string {
  const date = new Date(moment);
  const two = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
  );
}

const AGO_UNITS: [seconds: number, unit: string][] = [
  [365 * 86_400, "y"],
  [30 * 86_400, "mo"],
  [7 * 86_400, "w"],
  [86_400, "d"],
  [3_600, "h"],
  [60, "m"],
];

/** How long before `now` (in ms) a UTC moment was, in its largest whole unit: "2w ago". Under a
 *  minute is "just now". */
export function formatAgo(moment: string, now: number): string {
  const seconds = (now - new Date(moment).getTime()) / 1000;
  for (const [size, unit] of AGO_UNITS) {
    const count = Math.floor(seconds / size);
    if (count >= 1) return `${count}${unit} ago`;
  }
  return "just now";
}

/** When something happened, for a line in a list: "just now", "5 min ago", "3 hours ago",
 *  "1 day ago", and past a week the date itself ("Nov 24", with the year when it is not this one). */
export function formatWhen(moment: string, now: number): string {
  const seconds = (now - new Date(moment).getTime()) / 1000;
  const count = (size: number, name: string) => {
    const whole = Math.floor(seconds / size);
    return `${whole} ${name}${whole === 1 ? "" : "s"} ago`;
  };
  if (seconds < 60) return "just now";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return count(3_600, "hour");
  if (seconds < 7 * 86_400) return count(86_400, "day");
  const day = viewerLocal(moment).slice(0, 10);
  return formatLocalDate(day, day.slice(0, 4) !== String(new Date(now).getFullYear()));
}
