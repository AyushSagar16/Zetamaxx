"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChallengeSettings, SECTION } from "@/components/ChallengeSettings";
import { Skeleton } from "@/components/Skeleton";
import { NarrowPage } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { readChallengeSettings, saveChallengeSettings } from "@/lib/prefs";
import { STANDARD, cloneSettings, isStandard, validateSettings } from "@/lib/settings";
import type { Challenge } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Wide enough for an operation, with both its ranges, to be one line beside the section's name. */
const WIDTH = "max-w-2xl";

function Heading() {
  return (
    <header>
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
      <div className="mt-8">
        <ChallengeSettings settings={draft} onChange={setDraft} />
        {/* The button stands under the settings, in their column. */}
        <div className={SECTION}>
          <div className="sm:col-start-2">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Button type="submit" variant="primary" disabled={!!problem || create.isPending}>
                {create.isPending ? "Creating…" : "Create challenge link"}
              </Button>
              {!isStandard(draft) && (
                <Button variant="link" size="sm" className="px-0" onClick={() => setDraft(cloneSettings(STANDARD))}>
                  Reset
                </Button>
              )}
            </div>
            {/* Always there, one line tall even when empty, so nothing moves when it is needed. */}
            <p role="alert" className="mt-3 min-h-5 text-sm text-danger">
              {problem ?? (create.isError ? errorMessage(create.error) : null)}
            </p>
          </div>
        </div>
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
        <div className="mt-8" aria-hidden="true">
          <div className={SECTION}>
            <Skeleton className="h-10 w-72 sm:col-start-2 sm:h-12" />
          </div>
          <div className={SECTION}>
            <div className="space-y-4 sm:col-start-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-7 w-full max-w-md" />
              ))}
            </div>
          </div>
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
