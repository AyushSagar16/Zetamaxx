// The words that go with a game's link: the text the Share button copies, from the results screen
// and from a saved game's page, and what a chat writes beside the link's card.

import { isStandard, type GameSettings } from "./settings";
import type { GameSummary } from "./types";

export type SharedGame = {
  score: number;
  settings: GameSettings;
  /** True when this game set a new PR, which the text then says. Only ranked games have one. */
  isPr?: boolean;
  /** The username of whoever played it, when that is not the one sharing it. */
  player?: string;
};

/** The score in a sentence, then the link (the site, or the game's own page) on its own line. A
 *  custom game says only that it was one: its settings (the duration included) are left out. */
export function shareText({ score, settings, isPr = false, player }: SharedGame, url: string): string {
  const scored = isPr && !player ? `I just set a new PR of ${score}` : `${player ?? "I"} scored ${score}`;
  const game = isStandard(settings) ? `in ${settings.duration} seconds` : "in a custom game";
  return `${scored} ${game} of mental math on Zetamaxx. Can you beat it?\n${url}`;
}

/** The title and the line under it for a saved game's link. */
export function gameLinkText({ user, score, duration_s }: Pick<GameSummary, "user" | "score" | "duration_s">) {
  return {
    title: `${user.username} scored ${score} on Zetamaxx`,
    description: `${score} ${score === 1 ? "problem" : "problems"} in ${duration_s} seconds. Think you can do better?`,
  };
}
