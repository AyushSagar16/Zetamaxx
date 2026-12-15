import { avatarColour, initialsOf } from "@/lib/avatar";
import { CARD_SIZE, RoundBadge, SEAT, apiGet, picture, siteCard, versusCard } from "@/lib/og";
import type { Challenge } from "@/lib/types";

// The card a chat shows for a 1v1's link: who is challenging (the username, as a signed-out
// visitor is told), across from an empty seat. Not the settings: the host can change those under
// the same link, and a chat keeps the card it first saw.
export const alt = "A 1v1 challenge on Zetamaxx.";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const challenge = await apiGet<Challenge>(`/challenges/${encodeURIComponent(code)}`);
  if (!challenge) return siteCard();
  const { user } = challenge.host;
  return versusCard({
    name: user?.username ?? null,
    seat: user && <RoundBadge size={SEAT} src={await picture(user.avatar_url)} initials={initialsOf(user)} colour={avatarColour(user.username)} />,
  });
}
