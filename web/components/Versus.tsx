import { Avatar } from "@/components/Avatar";
import { pictured, playerName } from "@/lib/challenge";
import type { ChallengePlayer } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One player's result: their picture over their name and their score. */
function Side({ player, mine = false, score }: { player: ChallengePlayer; mine?: boolean; score: number }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <Avatar user={pictured(player, mine)} size={56} />
      <p className="mt-2 max-w-full truncate text-sm font-medium">{mine ? "You" : playerName(player)}</p>
      <p className="nums mt-6 text-5xl font-medium leading-none sm:text-6xl">{score}</p>
    </div>
  );
}

/** How a 1v1 ended, side by side: whoever is looking on the left. */
export function Versus({
  me,
  opponent,
  scores,
  className,
}: {
  me: ChallengePlayer;
  opponent: ChallengePlayer;
  scores: { mine: number; theirs: number };
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-[1fr_auto_1fr] gap-3", className)}>
      <Side player={me} mine score={scores.mine} />
      <span className="pt-4.5 text-sm text-muted">vs</span>
      <Side player={opponent} score={scores.theirs} />
    </div>
  );
}
