"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChallengeSettings } from "@/components/ChallengeSettings";
import { Skeleton } from "@/components/Skeleton";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { readChallengeSettings, saveChallengeSettings } from "@/lib/prefs";
import { STANDARD, cloneSettings, isStandard, validateSettings } from "@/lib/settings";
import type { Challenge } from "@/lib/types";
import { cn } from "@/lib/utils";

/** As wide as an operation's name and both its ranges need on one line, and no wider. */
const WIDTH = "max-w-md";

function Heading() {
  return (
    <header>
      <h1 className="text-2xl font-semibold tracking-tight">Start a 1v1</h1>
      <p className="mt-2 text-sm text-muted">Same problems, same time. Whoever solves more wins.</p>
    </header>
  );
}

function ChallengeForm() {
  const router = useRouter();
  const [draft, setDraft] = useState(() => cloneSettings(readChallengeSettings()));
  const problem = validateSettings(draft);
  const create = useMutation({
    mutationFn: () => api<Challenge>("/challenges", { method: "POST", body: { settings: draft } }),
    onSuccess: ({ code }) => {
      saveChallengeSettings(draft);
      router.push(`/challenge/${code}`);
    },
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem && !create.isPending) create.mutate();
      }}
    >
      <div className="mt-10">
        <ChallengeSettings settings={draft} onChange={setDraft} />
      </div>
      <Button type="submit" variant="primary" className="mt-8 h-11 w-full" disabled={!!problem || create.isPending}>
        {create.isPending ? "Creating…" : "Create challenge link"}
      </Button>
      {/* One line, always there even when empty, so nothing moves when it is needed: what is
          wrong, or the way back to the standard settings. */}
      <div className="mt-3 flex min-h-8 items-center justify-between gap-4 text-sm">
        <p role="alert" className="text-danger">
          {problem ?? (create.isError ? errorMessage(create.error) : null)}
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
  if (!isLoaded) {
    return (
      <NarrowPage busy className={WIDTH}>
        <Heading />
        <div aria-hidden="true">
          <Skeleton className="mt-10 h-20" />
          <Skeleton className="mt-10 h-60" />
          <Skeleton className="mt-8 h-11" />
        </div>
      </NarrowPage>
    );
  }
  return (
    <NarrowPage className={WIDTH}>
      <div className="fade-in">
        <Heading />
        {isSignedIn ? (
          <ChallengeForm />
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
