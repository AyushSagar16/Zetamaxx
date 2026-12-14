import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestTime } from "@/components/RequestTime";
import { JoinSkeleton, JoinView } from "@/components/views/JoinView";
import { SITE_CARD } from "@/lib/site";

// The second half is what a chat writes beside the invite's card (opengraph-image.tsx).
export const metadata: Metadata = {
  title: "Join a group · Zetamaxx",
  openGraph: {
    ...SITE_CARD,
    title: "Join a group on Zetamaxx",
    description: "Join this group on Zetamaxx and see who can solve the most problems in two minutes.",
  },
};

// The invite code is only known at request time, so the view that reads it renders inside Suspense.
export default function JoinPage() {
  return (
    <>
      <RequestTime />
      <Suspense fallback={<JoinSkeleton />}>
        <JoinView />
      </Suspense>
    </>
  );
}
