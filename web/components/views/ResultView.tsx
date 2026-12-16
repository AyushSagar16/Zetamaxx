"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { BestBadge } from "@/components/BestBadge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProblemTimes } from "@/components/ProblemTimes";
import { FinalScore } from "@/components/Results";
import { ShareButton } from "@/components/ShareButton";
import { ResultSkeleton } from "@/components/Skeleton";
import { PageShell } from "@/components/layout";
import { displayName } from "@/components/UserLink";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import { settingsChanges } from "@/lib/settings";
import type { GameDetail, Stats } from "@/lib/types";

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <PageShell>
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted">{children}</p>
        <Link href="/" className={cn(buttonVariants({ variant: "primary" }), "mt-6")}>
          Play
        </Link>
      </div>
    </PageShell>
  );
}

/** A range may not be split after its dash at the end of a line: "2–100" stays whole. */
const unbroken = (text: string) => text.replaceAll("–", "–\u2060");

/** One saved game, at a shareable address: the score and who played
 *  it, what was changed for a custom game, then every problem with its time. It all lies on the
 *  page, in no card, with rules between the lines. */
export function ResultView() {
  const { gameId } = useParams<{ gameId: string }>();
  const game = useQuery({ queryKey: ["game", gameId], queryFn: () => api<GameDetail>(`/games/${gameId}`) });
  const { me } = useMe();
  const username = game.data?.user.username;
  // The PB is public, so it can mark this game even for viewers who are not the player.
  const stats = useQuery({
    queryKey: ["stats", username],
    queryFn: () => api<Stats>(`/users/${username}/stats`),
    enabled: !!username && !!game.data?.is_ranked,
  });

  // "Play again" takes focus once the results are on screen, so Enter starts the next game.
  const playAgain = useRef<HTMLAnchorElement>(null);
  // A ranked game also waits for the player's stats, so the PR badge is there from the first paint
  // instead of appearing beside the score when it arrives.
  const loaded = game.isSuccess && !stats.isLoading;
  useEffect(() => {
    if (loaded) playAgain.current?.focus();
  }, [loaded]);

  if (game.isPending || stats.isLoading) return <ResultSkeleton />;
  if (game.isError) {
    const status = game.error instanceof ApiError ? game.error.status : 0;
    if (status === 404) return <Message title="Game not found">This game doesn&apos;t exist, or was never saved</Message>;
    return <Message title="Couldn't load this game">{errorMessage(game.error)}</Message>;
  }

  const data = game.data;
  const isPb = data.is_ranked && stats.data?.pb != null && data.score >= stats.data.pb;
  // The stats may know it before the session is ready here, and the other way round (see useProfile).
  const mine = !!stats.data?.is_self || me?.username === data.user.username;
  const changes = settingsChanges(data.settings);
  return (
    <PageShell>
      {/* The page's heading, for screen readers: the score below is the visible title. */}
      <h1 className="sr-only">
        {displayName(data.user)}: {data.score} in a {data.is_ranked ? "ranked" : "custom"} game
      </h1>
      <div className="fade-in">
        <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-6 sm:flex-nowrap">
          <div className="flex min-w-0 items-center gap-5">
            <FinalScore score={data.score} />
            <div className="min-w-0 text-sm">
              <p className="flex items-center gap-2.5">
                <Link href={`/u/${data.user.username}`} className="truncate text-base font-medium underline-offset-2 hover:underline">
                  {displayName(data.user)}
                </Link>
                {isPb && <BestBadge>PR</BestBadge>}
              </p>
              <p className="nums mt-1 text-muted">
                {data.is_ranked ? "Ranked" : "Custom"}, {data.duration_s} seconds
                {/* A line of its own where the buttons leave no room for it beside the rest. */}
                <span className="max-md:hidden"> · </span>
                <span className="max-md:block">{formatLocalDateTime(data.local_finished_at)}</span>
              </p>
            </div>
          </div>
          {/* On a phone the two share the width of the page, to the edges of the lists below. */}
          <div className="flex shrink-0 gap-3 max-sm:w-full">
            <Link href="/" ref={playAgain} className={cn(buttonVariants({ variant: "primary" }), "max-sm:flex-1")} data-testid="play-again">
              Play again
            </Link>
            <ShareButton
              score={data.score}
              settings={data.settings}
              // "I scored" on the player's own game, their username on anyone else's (never the
              // full name, which signed-out readers of the text may not see).
              player={mine ? undefined : data.user.username}
              path={`/results/${data.id}`}
              className="max-sm:flex-1"
            />
          </div>
        </header>
        {changes.length > 0 && (
          <table className="nums mt-10 w-full text-left text-sm" data-testid="custom-settings">
            <thead>
              <tr className="h-9 text-muted">
                <th scope="col" className="w-[30%] font-normal sm:w-2/5">Changed</th>
                <th scope="col" className="w-[35%] font-normal sm:w-[30%]">This game</th>
                <th scope="col" className="w-[35%] font-normal sm:w-[30%]">Ranked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border border-y border-border">
              {changes.map(({ label, value, standard }) => (
                <tr key={label} className="h-9">
                  <th scope="row" className="pr-3 font-medium">{label}</th>
                  <td className="py-2 pr-3">{unbroken(value)}</td>
                  <td className="py-2 text-muted">{unbroken(standard)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <ProblemTimes problems={data.problems} />
      </div>
    </PageShell>
  );
}
