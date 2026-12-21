import { avatarColour, initialsOf } from "@/lib/avatar";
import { CARD_SIZE, RoundBadge, SEAT, apiGet, picture, siteCard, versusCard } from "@/lib/og";
import { hostOf } from "@/lib/challenge";
import type { Challenge } from "@/lib/types";

// The card a chat shows for a Versus game's link: who is inviting (the username, as a signed-out
// visitor is told), across from an empty seat. Not the settings: the host can change those under
// the same link, and a chat keeps the card it first saw.
export const alt = "A Versus game on Zetamaxx.";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const challenge = await apiGet<Challenge>(`/challenges/${encodeURIComponent(code)}`);
  if (!challenge) return siteCard();
  const user = hostOf(challenge)?.user;
  return versusCard({
    name: user?.username ?? null,
    seat: user && <RoundBadge size={SEAT} src={await picture(user.avatar_url)} initials={initialsOf(user)} colour={avatarColour(user.username)} />,
  });
}
