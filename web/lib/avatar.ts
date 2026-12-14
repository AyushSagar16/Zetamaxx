// What stands in for a player's picture: their initials on a muted colour. Used by the page's
// avatar (components/Avatar.tsx) and by the link card of a profile (lib/og.tsx).
import type { UserBrief } from "./types";

// Picked by a hash of the username, so a user always gets the same colour.
const COLORS = ["#5b7c99", "#7a6c9c", "#5f8f7b", "#a0705c", "#8a7f52", "#6b8791", "#96687f", "#6f7f5a"];

export function avatarColour(username: string): string {
  const text = username.toLowerCase();
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return COLORS[hash % COLORS.length];
}

export function initialsOf(user: Pick<UserBrief, "username" | "display_name">): string {
  const words = (user.display_name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  return (words[0] ?? user.username).slice(0, 2).toUpperCase();
}
