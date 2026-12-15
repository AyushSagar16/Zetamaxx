"use client";

import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { problemsOf } from "@/components/StartScreen";
import { playerName } from "@/lib/challenge";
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

/** One seat. With nobody in it, a dashed circle stands where the picture will be. */
function PlayerRow({ player, name, status }: { player: ChallengePlayer | null; name: string; status: string }) {
  return (
    <li className="flex h-15 items-center gap-3">
      {player ? (
        <Avatar user={player.user ?? { username: "Guest", display_name: null, avatar_url: null }} size={36} />
      ) : (
        <span aria-hidden="true" className="h-9 w-9 shrink-0 rounded-full border border-dashed border-muted" />
      )}
      <span className={cn("min-w-0 flex-1 truncate font-medium", !player && "text-muted")}>{name}</span>
      <span className="shrink-0 text-muted">{status}</span>
    </li>
  );
}

/** Both players, the challenger first, whoever is looking. */
export function PlayersList({ challenge: { role, host, guest } }: { challenge: Challenge }) {
  const status = (player: ChallengePlayer) => (player.here ? "Ready" : "Not on this page");
  return (
    <Section title="Players">
      <PlayerRow player={host} name={role === "host" ? "You" : playerName(host)} status={role === "host" ? "Ready" : status(host)} />
      {guest ? (
        <PlayerRow player={guest} name={role === "guest" ? "You" : playerName(guest)} status={role === "guest" ? "Ready" : status(guest)} />
      ) : (
        <PlayerRow player={null} name={role === "host" ? "Your opponent" : "You"} status={role === "host" ? "Waiting…" : "Invited"} />
      )}
    </Section>
  );
}

/** The game they will play: its length and the operations that are on. */
export function GameList({ settings, aside }: { settings: GameSettings; aside?: ReactNode }) {
  const row = "flex h-10 items-center justify-between gap-4";
  return (
    <Section title="Game" aside={aside}>
      <li className={row}>
        <span className="font-medium">Time</span>
        <span className="nums">{settings.duration} seconds</span>
      </li>
      {OPS.filter((op) => settings.ops[op]).map((op) => (
        <li key={op} className={row}>
          <span className="font-medium">{OP_LABELS[op]}</span>
          <span className={op === "add" || op === "mul" ? "nums" : "text-muted"}>{problemsOf(op, settings)}</span>
        </li>
      ))}
    </Section>
  );
}
