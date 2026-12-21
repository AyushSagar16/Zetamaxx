import { Avatar } from "@/components/Avatar";
import { pictured, playerName, type Placed } from "@/lib/challenge";
import { cn } from "@/lib/utils";

/** A Versus game's leaderboard: a line to each player, the best first, with the place they came,
 *  their picture, name and score. The line of whoever is looking is tinted. A long one scrolls
 *  inside itself, so what comes after it stays within reach. */
export function Standings({ rows, me, className }: { rows: Placed[]; me: string | null; className?: string }) {
  return (
    <ol className={cn("max-h-[21.5rem] divide-y divide-border overflow-y-auto border-y border-border text-sm", className)} aria-label="Leaderboard" data-testid="standings">
      {rows.map(({ player, score, place }) => {
        const mine = player.id === me;
        return (
          <li key={player.id} className={cn("flex h-12 items-center gap-3 px-3", mine && "bg-accent/10")} aria-current={mine || undefined}>
            <span className="nums w-6 shrink-0 text-muted">
              {place}
              <span className="sr-only">{place === 1 ? " (first)" : ""}</span>
            </span>
            <Avatar user={pictured(player)} size={28} />
            <span className={cn("min-w-0 flex-1 truncate font-medium", mine && "text-accent-ink")}>{mine ? "You" : playerName(player)}</span>
            {!player.here && <span className="shrink-0 text-muted max-[380px]:hidden">Left</span>}
            <span className="nums shrink-0 text-base font-medium">{score}</span>
          </li>
        );
      })}
    </ol>
  );
}
