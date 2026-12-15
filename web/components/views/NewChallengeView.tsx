"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChallengeSettings } from "@/components/ChallengeSettings";
import { Skeleton } from "@/components/Skeleton";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { readChallengeSettings, saveChallengeSettings } from "@/lib/prefs";
import { STANDARD, cloneSettings, isStandard, validateSettings, type GameSettings } from "@/lib/settings";
import type { Challenge } from "@/lib/types";
import { cn } from "@/lib/utils";

/** As wide as an operation's name and both its ranges need on one line, and no wider. */
export const FORM_WIDTH = "max-w-md";

export function FormHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted">{children}</p>
    </header>
  );
}

/** A 1v1's settings and the button that saves them: to make a challenge, or to change one. They
 *  are also kept for the next challenge. */
export function ChallengeForm({
  initial,
  action,
  busy,
  onSave,
  onCancel,
}: {
  initial: GameSettings;
  action: string;
  /** What the button says meanwhile. */
  busy: string;
  onSave: (settings: GameSettings) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(() => cloneSettings(initial));
  const problem = validateSettings(draft);
  const save = useMutation({
    mutationFn: () => {
      saveChallengeSettings(draft);
      return onSave(draft);
    },
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem && !save.isPending) save.mutate();
      }}
    >
      <div className="mt-10">
        <ChallengeSettings settings={draft} onChange={setDraft} />
      </div>
      <div className="mt-8 flex gap-3">
        <Button type="submit" variant="primary" className="h-11 flex-1" disabled={!!problem || save.isPending}>
          {save.isPending ? busy : action}
        </Button>
        {onCancel && (
          <Button className="h-11" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {/* One line, always there even when empty, so nothing moves when it is needed: what is
          wrong, or the way back to the standard settings. */}
      <div className="mt-3 flex min-h-8 items-center justify-between gap-4 text-sm">
        <p role="alert" className="text-danger">
          {problem ?? (save.isError ? errorMessage(save.error) : null)}
        </p>
        {!isStandard(draft) && (
          <Button variant="link" size="sm" className="shrink-0 px-0" onClick={() => setDraft(cloneSettings(STANDARD))}>
            Reset
          </Button>
        )}
      </div>
    </form>
  );
}

/** Where a 1v1 begins: its settings, and the button that makes a link to send. Reached from the
 *  header and from a friend's or group member's menu. Only someone signed in can make one. */
export function NewChallengeView() {
  const { isLoaded, isSignedIn } = useMe();
  const router = useRouter();
  const heading = <FormHeading title="Start a 1v1">Same problems, same time. Whoever solves more wins.</FormHeading>;
  if (!isLoaded) {
    return (
      <NarrowPage busy className={FORM_WIDTH}>
        {heading}
        <div aria-hidden="true">
          <Skeleton className="mt-10 h-20" />
          <Skeleton className="mt-10 h-60" />
          <Skeleton className="mt-8 h-11" />
        </div>
      </NarrowPage>
    );
  }
  return (
    <NarrowPage className={FORM_WIDTH}>
      <div className="fade-in">
        {heading}
        {isSignedIn ? (
          <ChallengeForm
            initial={readChallengeSettings()}
            action="Create challenge link"
            busy="Creating…"
            onSave={async (settings) => {
              const { code } = await api<Challenge>("/challenges", { method: "POST", body: { settings } });
              router.push(`/challenge/${code}`);
            }}
          />
        ) : (
          <div className="mt-6">
            <Link href={`/sign-in?redirect_url=${encodeURIComponent("/challenge")}`} className={cn(buttonVariants({ variant: "primary" }))}>
              Sign in to challenge someone
            </Link>
            <p className="mt-3 text-sm text-muted">Your opponent won&apos;t need an account.</p>
          </div>
        )}
      </div>
    </NarrowPage>
  );
}
