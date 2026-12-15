import { avatarColour, initialsOf } from "@/lib/avatar";
import { CARD_SIZE, RoundBadge, apiGet, picture, siteCard, subjectCard } from "@/lib/og";
import { OPS, OP_SYMBOLS } from "@/lib/settings";
import type { Challenge } from "@/lib/types";

// The card a chat shows for a 1v1's link: who is challenging (the username, as a signed-out
// visitor is told), how long the game is and what is in it.
export const alt = "A 1v1 challenge on Zetamaxx: who sent it, its length and its operations.";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const challenge = await apiGet<Challenge>(`/challenges/${encodeURIComponent(code)}`);
  if (!challenge) return siteCard();
  const user = challenge.host.user ?? { username: "Guest", display_name: null, avatar_url: null };
  const { duration, ops } = challenge.settings;
  return subjectCard({
    badge: <RoundBadge src={await picture(user.avatar_url)} initials={initialsOf(user)} colour={avatarColour(user.username)} />,
    lead: "1v1 challenge from",
    name: user.username,
    figures: [
      { icon: "clock", label: "Time", value: `${duration} seconds` },
      { icon: "bars", label: "Problems", value: OPS.filter((op) => ops[op]).map((op) => OP_SYMBOLS[op]).join("  ") },
    ],
  });
}
