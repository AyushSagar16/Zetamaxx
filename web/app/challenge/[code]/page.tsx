import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestTime } from "@/components/RequestTime";
import { ChallengeSkeleton, ChallengeView } from "@/components/views/ChallengeView";
import { apiGet } from "@/lib/og";
import { SITE_CARD } from "@/lib/site";
import { inviteTitle } from "@/lib/challenge";
import type { Challenge } from "@/lib/types";

// What a chat writes beside the challenge's card (opengraph-image.tsx): who is challenging, and how long
// the game is. The API answers as to a signed-out visitor, so it is the username, never the name.
export async function generateMetadata({ params }: PageProps<"/challenge/[code]">): Promise<Metadata> {
  const { code } = await params;
  const challenge = await apiGet<Challenge>(`/challenges/${encodeURIComponent(code)}`);
  return {
    title: "1v1 · Zetamaxx",
    openGraph: {
      ...SITE_CARD,
      title: challenge ? inviteTitle(challenge.host) : "A 1v1 on Zetamaxx",
      description: challenge
        ? `${challenge.settings.duration} seconds of mental math, the same problems for both of you. Whoever solves more wins.`
        : "The same problems, the same time. Whoever solves more wins.",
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
