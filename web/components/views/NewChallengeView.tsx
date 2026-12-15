"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { SettingsFields } from "@/components/SettingsFields";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { readChallengeSettings, saveChallengeSettings } from "@/lib/prefs";
import { STANDARD, cloneSettings, isStandard, validateSettings } from "@/lib/settings";
import type { Challenge } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The settings window's width: the number ranges of one operation fit on one line. */
const WIDTH = "max-w-[26rem]";

function Heading() {
  return (
    <header className="text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Start a 1v1</h1>
      <p className="mt-2 text-sm text-muted">You both get the same problems and the same time. Whoever solves more wins.</p>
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
      <Card className="mt-6">
        <SettingsFields settings={draft} onChange={setDraft} />
        {/* Always there, one line tall even when empty, so nothing moves when it is needed. */}
        <p role="alert" className="mt-3 min-h-5 text-sm text-danger">
          {problem ?? (create.isError ? errorMessage(create.error) : null)}
        </p>
        <div className="mt-1 flex items-center justify-between gap-3">
          {isStandard(draft) ? (
            <span />
          ) : (
            <Button variant="link" size="sm" className="px-0 text-xs" onClick={() => setDraft(cloneSettings(STANDARD))}>
              Reset to standard
            </Button>
          )}
          <Button type="submit" variant="primary" disabled={!!problem || create.isPending}>
            {create.isPending ? "Creating…" : "Create challenge link"}
          </Button>
        </div>
      </Card>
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
        <Skeleton className="mt-6 h-112 rounded-card" />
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
          <div className="mt-6 text-center">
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
