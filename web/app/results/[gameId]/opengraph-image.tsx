import { avatarColour, initialsOf } from "@/lib/avatar";
import { formatMs } from "@/lib/format";
import { CARD_SIZE, RoundBadge, apiGet, picture, siteCard, subjectCard } from "@/lib/og";
import { median } from "@/lib/pace";
import type { GameDetail } from "@/lib/types";

// The card a chat shows for a link to a saved game: who played it (the username, as a signed-out
// visitor is told) and what kind of game it was, the score, and the median and fastest times.
export const alt = "A game on Zetamaxx: the player, their score and how fast they solved the problems.";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const game = await apiGet<GameDetail>(`/games/${encodeURIComponent(gameId)}`);
  if (!game) return siteCard();
  const { user } = game;
  const times = game.problems.map((p) => p.ms);
  return subjectCard({
    badge: <RoundBadge src={await picture(user.avatar_url)} initials={initialsOf(user)} colour={avatarColour(user.username)} />,
    name: user.username,
    note: `${game.is_ranked ? "Ranked" : "Custom"}, ${game.duration_s} seconds`,
    score: game.score,
    figures: [
      { icon: "clock", label: "Median time", value: formatMs(median(times)) },
      { icon: "bolt", label: "Fastest", value: formatMs(Math.min(...times)) },
    ],
  });
}
