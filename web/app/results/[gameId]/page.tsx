import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestTime } from "@/components/RequestTime";
import { ResultSkeleton } from "@/components/Skeleton";
import { ResultView } from "@/components/views/ResultView";
import { apiGet } from "@/lib/og";
import { gameLinkText } from "@/lib/share";
import { SITE_CARD } from "@/lib/site";
import type { GameDetail } from "@/lib/types";

// What a chat writes beside the game's card (opengraph-image.tsx). The API answers as to a
// signed-out visitor, so it is the username, never the name. No such game: the site's own words.
export async function generateMetadata({ params }: PageProps<"/results/[gameId]">): Promise<Metadata> {
  const { gameId } = await params;
  const game = await apiGet<GameDetail>(`/games/${encodeURIComponent(gameId)}`);
  return {
    title: "Results · Zetamaxx",
    ...(game && { openGraph: { ...SITE_CARD, ...gameLinkText(game) } }),
  };
}

// The game id is only known at request time, so the view that reads it renders inside Suspense.
export default function ResultPage() {
  return (
    <>
      <RequestTime />
      <Suspense fallback={<ResultSkeleton />}>
        <ResultView />
      </Suspense>
    </>
  );
}
