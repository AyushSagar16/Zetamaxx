import { formatScore } from "@/lib/format";
import { monogram } from "@/lib/groups";
import { CARD_SIZE, LetterBadge, apiGet, siteCard, subjectCard } from "@/lib/og";
import type { InvitePreview } from "@/lib/types";

// The card a chat shows for a group's invite link: the group alone (its letter, name, size,
// streak and record), as on the invite page. It names no members, and nobody as the sender:
// the link does not say who sent it.
export const alt = "An invite to a group on Zetamaxx: its size, streak and record.";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const invite = await apiGet<InvitePreview>(`/invites/${encodeURIComponent(code)}`);
  if (!invite) return siteCard();
  const { group } = invite;
  return subjectCard({
    badge: <LetterBadge letter={monogram(group.name)} />,
    lead: "You're invited to join",
    name: group.name,
    figures: [
      { icon: "people", label: group.member_count === 1 ? "Member" : "Members", value: `${group.member_count}` },
      { icon: "flame", label: "Day streak", value: `${group.streak}` },
      { icon: "crown", label: "Group record", value: formatScore(group.record) },
    ],
  });
}
