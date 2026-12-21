// The parts of a Versus game that need neither React nor the network.

import type { Challenge, ChallengePlayer, UserBrief } from "./types";

/** Within this many problems of each other, two players are about even. */
const EVEN_WITHIN = 1;

export type Standing = "ahead" | "even" | "behind";

/** How a player is doing against another one during the game. */
export function standing(mine: number, theirs: number): Standing {
  if (Math.abs(mine - theirs) <= EVEN_WITHIN) return "even";
  return mine > theirs ? "ahead" : "behind";
}

/** The address to send to the other players. */
export function challengeLink(origin: string, code: string): string {
  return `${origin}/challenge/${code}`;
}

/** The player who is looking, if they have joined. */
export function ownPlayer({ me, players }: Challenge): ChallengePlayer | null {
  return players.find((player) => player.id === me) ?? null;
}

/** The player who made the challenge, and starts its games. */
export function hostOf({ players }: Challenge): ChallengePlayer | null {
  return players.find((player) => player.host) ?? null;
}

/** "1st", "2nd", "3rd", "11th", "22nd". */
export function ordinal(place: number): string {
  const tens = place % 100;
  const ending = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${place}${ending}`;
}

export type Placed = { player: ChallengePlayer; score: number; place: number };

/** The leaderboard of the game under way or just over: its players by score, the earlier to join
 *  first among equals. Players with the same score share a place, and the next one down counts
 *  them all (1, 1, 3). `own` puts a score of this page's counting in place of the server's. */
export function standings(players: ChallengePlayer[], own?: { id: string | null; score: number }): Placed[] {
  const rows = players
    .filter((player) => player.playing)
    .map((player) => ({ player, score: own && player.id === own.id ? own.score : player.score }))
    .sort((a, b) => b.score - a.score || a.player.seat - b.player.seat);
  return rows.map((row) => ({ ...row, place: 1 + rows.filter((other) => other.score > row.score).length }));
}

/** Where a player with `mine` stands among the `others` while the game runs: their place, and whom
 *  to measure against, which is the best of the others (so the runner-up, for whoever leads). */
export function race(mine: number, others: ChallengePlayer[]): { place: number; of: number; rival: ChallengePlayer | null } {
  const [rival = null] = [...others].sort((a, b) => b.score - a.score || a.seat - b.seat);
  return { place: 1 + others.filter((other) => other.score > mine).length, of: others.length + 1, rival };
}

/** A player's name. One without an account goes by their seat: "Player 4". Several players may
 *  have none, the reader among them. */
export function playerName(player: ChallengePlayer): string {
  return player.user ? player.user.display_name || player.user.username : `Player ${player.seat}`;
}

/** Whose picture to show for a player: one without an account has only letters for it ("P4"). */
export function pictured(player: ChallengePlayer): UserBrief {
  return player.user ?? { username: `Player ${player.seat}`, display_name: `P ${player.seat}`, avatar_url: null };
}

/** What an invitation says. A host without an account has no name to give. */
export function inviteTitle(host: ChallengePlayer | null): string {
  return host?.user ? `${playerName(host)} invited you to Versus` : "You're invited to Versus";
}

/** The moment a game starts, on this page's own clock (`performance.now()`): the server says how
 *  long from its answer, which was written about half the round trip before it arrived. */
export function startMoment(startsInMs: number, sentAt: number, receivedAt: number): number {
  return receivedAt - (receivedAt - sentAt) / 2 + startsInMs;
}

// A player with no account is known to the server by the token they were given on making or
// joining a challenge. The last few are kept, newest first: a link sent earlier may still be
// joined after another challenge has been made.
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
  const stored = readTokens();
  // Storage that is full can be read but not written: what it lacks is only in `held`.
  const unstored = held.filter((one) => !stored.some((other) => other.code === one.code));
  held = [{ code, token }, ...[...unstored, ...stored].filter((one) => one.code !== code)].slice(0, TOKENS_KEPT);
  try {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(held));
  } catch {
    // Kept in `held`.
  }
}

export function readToken(code: string): string | null {
  return [...readTokens(), ...held].find((one) => one.code === code)?.token ?? null;
}

/** A token of this browser's own making, in the form the server makes them: 32 random bytes. It is
 *  kept before it is sent, so a player whose "joined" was lost on the way is still the same player. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

// How far this tab's player has got in the game under way. The server hears of it once a second;
// a page reloaded or come back to in between carries on from here.
const PROGRESS_KEY = "zetamaxx.challengeProgress";

export function saveProgress(code: string, round: number, score: number): void {
  try {
    sessionStorage.setItem(PROGRESS_KEY, JSON.stringify({ code, round, score }));
  } catch {
    // Blocked: the server's count will do.
  }
}

export function readProgress(code: string, round: number): number {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(PROGRESS_KEY) ?? "null");
    const { code: of, round: during, score } = (saved ?? {}) as Record<string, unknown>;
    if (of === code && during === round && typeof score === "number" && Number.isInteger(score) && score > 0) return score;
  } catch {
    // Blocked or unreadable.
  }
  return 0;
}
