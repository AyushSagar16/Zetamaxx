// The parts of a 1v1 that need neither React nor the network.

import type { Challenge, ChallengePlayer, UserBrief } from "./types";

/** Within this many problems of each other, two players are about even. */
const EVEN_WITHIN = 1;

export type Standing = "ahead" | "even" | "behind";

/** How a player is doing against the other one during the game. */
export function standing(mine: number, theirs: number): Standing {
  if (Math.abs(mine - theirs) <= EVEN_WITHIN) return "even";
  return mine > theirs ? "ahead" : "behind";
}

/** The address to send to the opponent. */
export function challengeLink(origin: string, code: string): string {
  return `${origin}/challenge/${code}`;
}

/** The two players as the one looking sees them. Someone who is neither sees the host as their
 *  opponent, and nobody in the other seat unless it is taken. */
export function sides({ role, host, guest }: Challenge): { me: ChallengePlayer | null; opponent: ChallengePlayer | null } {
  return role === "host" ? { me: host, opponent: guest } : { me: guest, opponent: host };
}

/** The other player's name, where it stands alone. One without an account is "Opponent", not
 *  "Guest": whoever is reading may be a guest too. */
export function playerName(player: ChallengePlayer): string {
  return player.user ? player.user.display_name || player.user.username : "Opponent";
}

/** The other player's name inside a sentence, or at its start. */
export function nameInText(player: ChallengePlayer, start = false): string {
  return player.user ? playerName(player) : start ? "Your opponent" : "your opponent";
}

/** Whose picture to show for a player: one without an account has only letters for it. */
export function pictured(player: ChallengePlayer, mine: boolean): UserBrief {
  return player.user ?? { username: mine ? "Guest" : "Opponent", display_name: null, avatar_url: null };
}

/** What an invitation says. A host without an account has no name to give. */
export function inviteTitle(host: ChallengePlayer): string {
  return host.user ? `${playerName(host)} challenged you to a 1v1` : "You've been challenged to a 1v1";
}

/** The moment a game starts, on this page's own clock (`performance.now()`): the server says how
 *  long from its answer, which was written about half the round trip before it arrived. */
export function startMoment(startsInMs: number, sentAt: number, receivedAt: number): number {
  return receivedAt - (receivedAt - sentAt) / 2 + startsInMs;
}

// A player with no account is known to the server by the token they were given on making or
// accepting a challenge. The last few are kept, newest first: a link sent earlier may still be
// accepted after another challenge has been made.
const TOKENS_KEY = "zetamaxx.challengeTokens";
const TOKENS_KEPT = 10;
type Held = { code: string; token: string };
let held: Held[] = []; // for when storage is blocked: kept until the page is reloaded

function readTokens(): Held[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TOKENS_KEY) ?? "null");
    if (Array.isArray(stored)) return stored.filter((one) => typeof one?.code === "string" && typeof one.token === "string");
  } catch {
    // Blocked or unreadable.
  }
  return held;
}

export function saveToken(code: string, token: string): void {
  held = [{ code, token }, ...readTokens().filter((one) => one.code !== code)].slice(0, TOKENS_KEPT);
  try {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(held));
  } catch {
    // Kept in `held`.
  }
}

export function readToken(code: string): string | null {
  return [...readTokens(), ...held].find((one) => one.code === code)?.token ?? null;
}
