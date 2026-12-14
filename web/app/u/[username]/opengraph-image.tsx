import { avatarColour, initialsOf } from "@/lib/avatar";
import { formatScore } from "@/lib/format";
import { CARD_SIZE, RoundBadge, apiGet, picture, siteCard, subjectCard } from "@/lib/og";
import type { Series, Stats } from "@/lib/types";

// The card a chat shows for a link to a player's profile, on any of its pages: their picture
// and username (never the full name: whoever fetches a card is signed out), how much they have
// played, the scores of their last ranked games as a line, and their record, recent average
// and streak.
export const alt = "A player's profile on Zetamaxx: their record, recent average and streak.";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const player = `/users/${encodeURIComponent(username)}`;
  const [stats, series] = await Promise.all([apiGet<Stats>(`${player}/stats`), apiGet<Series>(`${player}/series?range=games`)]);
  if (!stats) return siteCard();
  const { user } = stats;
  return subjectCard({
    badge: <RoundBadge src={await picture(user.avatar_url)} initials={initialsOf(user)} colour={avatarColour(user.username)} />,
    name: user.username,
    note: stats.total_games === 0 ? "No games yet" : `${stats.total_games} ${stats.total_games === 1 ? "game" : "games"} played`,
    scores: series?.per === "game" ? series.points.map((point) => point.score) : [],
    figures: [
      { icon: "crown", label: "Personal record", value: formatScore(stats.pb) },
      { icon: "bars", label: "Recent average", value: formatScore(stats.recent_avg, 1) },
      { icon: "flame", label: "Day streak", value: `${stats.streak}` },
    ],
  });
}
