"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { isStandard, OP_LABELS, OP_SYMBOLS, OPS, type GameSettings, type Op } from "@/lib/settings";
import type { Stats } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { CrownIcon } from "./BestBadge";

// What the game's page shows before the first game: which game Start will begin. Like the
// results, it comes in parts, which the game screen lays out around the problem's line.

/** The chip over the heading: the kind of game, as in the settings window. */
export function StartMode({ settings }: { settings: GameSettings }) {
  const ranked = isStandard(settings);
  return (
    <Badge variant={ranked ? "tint" : "quiet"}>
      {ranked && <CrownIcon />}
      {ranked ? "Ranked game" : "Custom game"}
    </Badge>
  );
}

/** The game's length, on the line where the problems will be. */
export function StartHeading({ settings }: { settings: GameSettings }) {
  return (
    <h1 className="text-xl text-muted sm:text-2xl">
      <span className="nums text-[40px] font-medium leading-tight text-text sm:text-[64px]">{settings.duration}</span> seconds
    </h1>
  );
}

/** One operation's problems, in words: the two ranges, or what they are the reverse of. */
function problemsOf(op: Op, settings: GameSettings): ReactNode {
  if (!settings.ops[op]) return "Off";
  if (op === "sub") return "Addition in reverse";
  if (op === "div") return "Multiplication in reverse";
  const { a, b } = settings[op];
  return (
    <>
      {a.join("–")} <span className="text-muted">{OP_SYMBOLS[op]}</span> {b.join("–")}
    </>
  );
}

/** The problems those settings make: each operation with its ranges. `withLength` adds the game's
 *  length to the heading, where nothing else on the page gives it. */
export function ProblemsCard({ settings, withLength = false, className }: { settings: GameSettings; withLength?: boolean; className?: string }) {
  return (
    <Card className={cn("sm:p-4", className)}>
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <CardTitle>Problems</CardTitle>
        {withLength && <span className="nums text-sm font-medium">{settings.duration} seconds</span>}
      </div>
      <ul className="space-y-1.5 text-sm">
        {OPS.map((op) => (
          <li key={op} className={`flex justify-between gap-4 ${settings.ops[op] ? "" : "text-muted"}`}>
            <span>{OP_LABELS[op]}</span>
            <span className={op === "add" || op === "mul" ? "nums" : "text-muted"}>{problemsOf(op, settings)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The line under the card: the record to beat, or what happens to a score without one. */
function Standing({ settings }: { settings: GameSettings }) {
  const { me, isLoaded, isSignedIn } = useMe();
  const stats = useQuery({
    queryKey: ["stats", me?.username],
    queryFn: () => api<Stats>(`/users/${me?.username}/stats`),
    enabled: !!me,
  });
  if (!isLoaded) return null;
  if (!isSignedIn) {
    return (
      <>
        Playing as a guest.{" "}
        <Link href="/sign-in" className="text-accent-ink underline-offset-2 hover:underline">
          Sign in
        </Link>{" "}
        to keep your scores.
      </>
    );
  }
  if (!isStandard(settings)) return "Custom games are saved to your history, but set no record.";
  const pb = stats.data?.pb;
  if (pb == null) return stats.data ? "Your first ranked game sets your record." : null;
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="text-accent-ink">
        <CrownIcon />
      </span>
      Your record is <span className="nums font-medium text-text">{pb}</span>
    </span>
  );
}

/** Everything under the heading: how the game goes, the buttons, the problems and the record. */
export function StartDetails({ settings, actions }: { settings: GameSettings; actions: ReactNode }) {
  return (
    <>
      <p className="mx-auto max-w-xs text-center text-sm text-muted">
        Solve as many problems as you can. An answer counts the moment it is right, with no Enter.
      </p>

      <div className="mt-6 flex justify-center gap-3">{actions}</div>

      <ProblemsCard settings={settings} className="mx-auto mt-8 w-full max-w-sm" />

      {/* Its height is kept while the account loads, so the line arrives without moving anything. */}
      <p className="mt-4 min-h-5 text-center text-sm text-muted">
        <Standing settings={settings} />
      </p>
    </>
  );
}
