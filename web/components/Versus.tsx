import { Avatar } from "@/components/Avatar";
import { playerName } from "@/lib/challenge";
import type { ChallengePlayer } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One player: their picture over their name and a line under it. An empty seat is a dashed circle. */
function Seat({ player, name, note, score }: { player: ChallengePlayer | null; name: string; note?: string; score?: number }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      {player ? (
        <Avatar user={player.user ?? { username: "Guest", display_name: null, avatar_url: null }} size={56} />
      ) : (
        <span aria-hidden="true" className="h-14 w-14 rounded-full border border-dashed border-muted" />
      )}
      <p className={cn("mt-2 max-w-full truncate text-sm font-medium", !player && "text-muted")}>{name}</p>
      <p className="min-h-4 max-w-full truncate text-xs text-muted">{note}</p>
      {score !== undefined && <p className="nums mt-2 text-5xl font-medium leading-none sm:text-6xl">{score}</p>}
    </div>
  );
}

/** The two sides of a 1v1, whoever is looking on the left. `scores` adds how each of them did. */
export function Versus({
  me,
  opponent,
  isPlayer = true,
  scores,
  className,
}: {
  me: ChallengePlayer | null;
  opponent: ChallengePlayer | null;
  /** False for someone who has not accepted: the seat on their side is still empty. */
  isPlayer?: boolean;
  scores?: { mine: number; theirs: number };
  className?: string;
}) {
  // Between two players waiting to start: whether each is there to play.
  const waiting = isPlayer && !scores;
  return (
    <div className={cn("grid grid-cols-[1fr_auto_1fr] gap-3", className)}>
      <Seat player={isPlayer ? me : null} name="You" note={waiting ? "Ready" : undefined} score={scores?.mine} />
      <span className="pt-4.5 text-sm text-muted">vs</span>
      <Seat player={opponent} name={opponent ? playerName(opponent) : "Waiting…"} note={waiting && opponent ? (opponent.here ? "Ready" : "Not on this page") : undefined} score={scores?.theirs} />
    </div>
  );
}
