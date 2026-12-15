"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChallengeSettings } from "@/components/ChallengeSettings";
import { Skeleton } from "@/components/Skeleton";
import { NarrowPage } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { saveToken } from "@/lib/challenge";
import { useMe } from "@/lib/hooks";
import { readChallengeSettings, saveChallengeSettings } from "@/lib/prefs";
import { STANDARD, cloneSettings, isStandard, validateSettings, type GameSettings } from "@/lib/settings";
import type { Challenge } from "@/lib/types";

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
 *  header and from a friend's or group member's menu, and open to anyone, with an account or not. */
export function NewChallengeView() {
  const { isLoaded } = useMe(); // until then a signed-in player would be taken for a guest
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
        <ChallengeForm
          initial={readChallengeSettings()}
          action="Create challenge link"
          busy="Creating…"
          onSave={async (settings) => {
            const { code, token } = await api<Challenge & { token: string | null }>("/challenges", { method: "POST", body: { settings } });
            if (token) saveToken(code, token); // no account: this is what makes them the host
            router.push(`/challenge/${code}`);
          }}
        />
      </div>
    </NarrowPage>
  );
}
