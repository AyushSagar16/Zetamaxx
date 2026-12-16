import { cn } from "@/lib/utils";
import { TitledCard } from "@/components/layout";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// The bar itself is the primitive; this file holds the app's placeholders made of it.
export { Skeleton };

// A profile page's cards start 233px down the window (the site header, the profile header and
// the tabs), the page has 32px of padding under them and the footer is under that (17rem in
// all, and the footer's own height). CARD_FILL is the height left between, so a loading card
// is filled down to the footer at the bottom of the window. Only from the width where the
// cards sit side by side (a phone keeps three rows), and never less than three rows on a
// short window.
export const CARD_FILL = "md:h-[max(14.25rem,calc(100dvh-17rem-var(--footer-h)))]";
/** The same height as a floor, for a real card: it may grow past the window, a placeholder may not. */
export const CARD_MIN_FILL = "md:min-h-[calc(100dvh-17rem-var(--footer-h))]";

/** Placeholder rows that fill whatever height they are given. A row that does not fit is left
 *  out whole, not cut: it wraps into a second column, which is out of sight. */
export function SkeletonRows({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex min-h-0 flex-col flex-wrap content-start gap-x-8 gap-y-2 overflow-hidden", className)}>
      {Array.from({ length: 24 }, (_, i) => (
        <Skeleton key={i} className={cn("h-10 w-full shrink-0", i >= 3 && "max-md:hidden")} />
      ))}
    </div>
  );
}

const TILE_LABELS = ["Personal record", "Recent average", "Streak", "Improvement"];

/** Placeholder for a profile's header and tabs, the same size, so nothing jumps when they arrive. */
export function ProfileHeaderSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading profile">
      <div className="mb-4 flex items-center gap-4">
        <Skeleton className="h-16 w-16 shrink-0 rounded-full" />
        <div>
          <Skeleton className="h-8 w-48" />
          {/* Two lines on a phone, as in the real header: the username, then when they last played. */}
          <Skeleton className="mt-1 h-4 w-24 sm:w-56" />
          <Skeleton className="mt-1 h-4 w-44 sm:hidden" />
        </div>
      </div>
      <div aria-hidden="true" className="mb-6 flex h-10 items-center gap-6 border-b border-border">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-12" />
      </div>
    </div>
  );
}

/** Placeholder for what the "Score range" card holds: the three figures, the chart, the legend. */
export function ScoreRangeSkeleton() {
  return (
    <div aria-hidden="true">
      <Skeleton className="mb-3 h-11 w-72 max-w-full" />
      <Skeleton className="h-48" />
      <Skeleton className="mt-2 h-4 w-48" />
    </div>
  );
}

/** Placeholder for the profile's overview page, laid out like the page itself. */
export function ProfileOverviewSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {TILE_LABELS.map((label) => (
          <Card key={label}>
            <p className="text-xs text-muted">{label}</p>
            <Skeleton className="mt-1 h-8 w-16" />
            <Skeleton className="mt-0.5 h-4 w-24" />
          </Card>
        ))}
      </div>
      <TitledCard
        title="Ranked progress"
        // The legend and the range control, which wrap onto two lines on a phone as the real ones do.
        aside={
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-8 w-51" />
          </div>
        }
      >
        <Skeleton className="h-64" />
      </TitledCard>
      <TitledCard title="Score range">
        <ScoreRangeSkeleton />
      </TitledCard>
      <TitledCard title="Activity">
        <Skeleton className="h-39" />
      </TitledCard>
    </div>
  );
}

/** Placeholder for the Games page: the match history's card with its two controls (the type of
 *  game and the dates, at the widths they have before anything is chosen), filling the window's
 *  height like the list that replaces it. */
export function ProfileHistorySkeleton() {
  return (
    <div aria-hidden="true">
      <TitledCard
        title="Match history"
        aside={
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:justify-end">
            <Skeleton className="h-8 w-[10.375rem]" />
            <Skeleton className="h-8 w-[5.6875rem]" />
          </div>
        }
        className={cn("flex flex-col", CARD_FILL)}
      >
        <SkeletonRows className="flex-1" />
      </TitledCard>
    </div>
  );
}

/** Placeholder for a saved game's page, laid out like the page itself (components/views/ResultView.tsx). */
export function ResultSkeleton() {
  return (
    <main className="mx-auto w-full max-w-content flex-1 px-4 py-8" aria-busy="true" aria-label="Loading results">
      <div aria-hidden="true">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-6">
          <div className="flex min-h-17 items-center gap-5 sm:min-h-18">
            <Skeleton className="h-15 w-20 sm:h-18" />
            <div className="space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-44" />
            </div>
          </div>
          <div className="flex gap-3 max-sm:w-full">
            <Skeleton className="h-10 w-26 max-sm:flex-1" />
            <Skeleton className="h-10 w-28 max-sm:flex-1" />
          </div>
        </div>
        <div className="mb-3 mt-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-sm">
          <div>
            <p className="font-medium">Problems</p>
            <Skeleton className="mt-1.5 h-4 w-64" />
          </div>
          <Skeleton className="h-8 w-43" />
        </div>
        <div className="divide-y divide-border border-y border-border">
          {Array.from({ length: 14 }, (_, i) => (
            <div key={i} className="flex h-9 items-center justify-between">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-4 w-12" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
