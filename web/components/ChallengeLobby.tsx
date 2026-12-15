"use client";

import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { Skeleton } from "@/components/Skeleton";
import { problemsOf } from "@/components/StartScreen";
import { pictured, playerName } from "@/lib/challenge";
import { OPS, OP_LABELS, type GameSettings } from "@/lib/settings";
import type { Challenge, ChallengePlayer } from "@/lib/types";
import { cn } from "@/lib/utils";

// The two lists of a 1v1's page before the game: who is playing, and what. They are laid out as
// the settings are on the page that makes one (ChallengeSettings): lines with a rule between
// them, a name at the left edge and what there is to say about it at the right.

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="flex h-5 items-center justify-between">
        <h2 className="text-sm text-muted">{title}</h2>
        {aside}
      </div>
      <ul className="mt-3 divide-y divide-border border-y border-border text-sm">{children}</ul>
    </section>
  );
}

const GAME_ROW = "flex h-10 items-center justify-between gap-4";

/** One seat. With nobody in it, a dashed circle stands where the picture will be. */
function PlayerRow({ player, mine, status }: { player: ChallengePlayer | null; mine: boolean; status: string }) {
  return (
    <li className="flex h-15 items-center gap-3">
      {player ? (
        <Avatar user={pictured(player, mine)} size={36} />
      ) : (
        <span aria-hidden="true" className="h-9 w-9 shrink-0 rounded-full border border-dashed border-muted" />
      )}
      <span className={cn("min-w-0 flex-1 truncate font-medium", !player && "text-muted")}>{mine ? "You" : player ? playerName(player) : "Opponent"}</span>
      <span className="shrink-0 text-muted">{status}</span>
    </li>
  );
}

/** Both players, the challenger first, whoever is looking. */
export function PlayersList({ challenge: { role, host, guest }, aside }: { challenge: Challenge; aside?: ReactNode }) {
  const status = (player: ChallengePlayer) => (player.here ? "Ready" : "Not on this page");
  return (
    <Section title="Players" aside={aside}>
      <PlayerRow player={host} mine={role === "host"} status={role === "host" ? "Ready" : status(host)} />
      {guest ? (
        <PlayerRow player={guest} mine={role === "guest"} status={role === "guest" ? "Ready" : status(guest)} />
      ) : (
        <PlayerRow player={null} mine={role !== "host"} status={role === "host" ? "Waiting…" : "Invited"} />
      )}
    </Section>
  );
}

/** The game they will play: its length and the operations that are on. */
export function GameList({ settings, aside }: { settings: GameSettings; aside?: ReactNode }) {
  return (
    <Section title="Game" aside={aside}>
      <li className={GAME_ROW}>
        <span className="font-medium">Time</span>
        <span className="nums">{settings.duration} seconds</span>
      </li>
      {OPS.filter((op) => settings.ops[op]).map((op) => (
        <li key={op} className={GAME_ROW}>
          <span className="font-medium">{OP_LABELS[op]}</span>
          <span className={op === "add" || op === "mul" ? "nums" : "text-muted"}>{problemsOf(op, settings)}</span>
        </li>
      ))}
    </Section>
  );
}

/** Both lists before the challenge is known: the same headings, rules and line heights, with all
 *  four operations, as most games have. */
export function LobbyListsSkeleton() {
  return (
    <>
      <Section title="Players">
        {[0, 1].map((i) => (
          <li key={i} className="flex h-15 items-center gap-3">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="ml-auto h-4 w-14" />
          </li>
        ))}
      </Section>
      <Section title="Game">
        {Array.from({ length: 1 + OPS.length }, (_, i) => (
          <li key={i} className={GAME_ROW}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-32" />
          </li>
        ))}
      </Section>
    </>
  );
}
