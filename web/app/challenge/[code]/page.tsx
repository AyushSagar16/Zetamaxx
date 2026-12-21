import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestTime } from "@/components/RequestTime";
import { ChallengeSkeleton, ChallengeView } from "@/components/views/ChallengeView";
import { apiGet } from "@/lib/og";
import { SITE_CARD } from "@/lib/site";
import { hostOf, inviteTitle } from "@/lib/challenge";
import type { Challenge } from "@/lib/types";

// What a chat writes beside the challenge's card (opengraph-image.tsx). Like the card it leaves the
// settings out, since they can still change. The API answers as to a signed-out visitor, so it is the username, never the name.
export async function generateMetadata({ params }: PageProps<"/challenge/[code]">): Promise<Metadata> {
  const { code } = await params;
  const challenge = await apiGet<Challenge>(`/challenges/${encodeURIComponent(code)}`);
  return {
    title: "Versus · Zetamaxx",
    openGraph: {
      ...SITE_CARD,
      title: challenge ? inviteTitle(hostOf(challenge)) : "A Versus game on Zetamaxx",
      description: "Everyone gets the same math problems. Whoever solves the most before time runs out wins.",
    },
  };
}

// The code is only known at request time, so the view that reads it renders inside Suspense.
export default function ChallengePage() {
  return (
    <>
      <RequestTime />
      <Suspense fallback={<ChallengeSkeleton />}>
        <ChallengeView />
      </Suspense>
    </>
  );
}
