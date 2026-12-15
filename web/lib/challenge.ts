// The parts of a 1v1 that need neither React nor the network.

import type { Challenge, ChallengePlayer } from "./types";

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

export function playerName(player: ChallengePlayer): string {
  return player.user ? player.user.display_name || player.user.username : "Guest";
}

/** The moment a game starts, on this page's own clock (`performance.now()`): the server says how
 *  long from its answer, which was written about half the round trip before it arrived. */
export function startMoment(startsInMs: number, sentAt: number, receivedAt: number): number {
  return receivedAt - (receivedAt - sentAt) / 2 + startsInMs;
}

// A player with no account is known to the server by the token they were given on accepting. Only
// the last one is kept: it is of no use once its challenge is over.
const TOKEN_KEY = "zetamaxx.challengeToken";
let unstored: { code: string; token: string } | null = null;

export function saveToken(code: string, token: string): void {
  unstored = { code, token };
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(unstored));
  } catch {
    // Storage blocked: kept until the page is reloaded.
  }
}

export function readToken(code: string): string | null {
  if (unstored?.code === code) return unstored.token;
  try {
    const stored = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null");
    return stored?.code === code && typeof stored.token === "string" ? stored.token : null;
  } catch {
    return null;
  }
}
