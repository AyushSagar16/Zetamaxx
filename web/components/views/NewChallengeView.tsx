"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { ActionBar } from "@/components/ActionBar";
import { ChallengeSettings } from "@/components/ChallengeSettings";
import { NarrowPage } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { saveToken } from "@/lib/challenge";
import { readChallengeSettings, saveChallengeSettings } from "@/lib/prefs";
import { STANDARD, cloneSettings, isStandard, validateSettings, type GameSettings } from "@/lib/settings";
import type { Challenge } from "@/lib/types";

/** As wide as an operation's name and both its ranges need on one line, and no wider. */
export const FORM_WIDTH = "max-w-md";

export function FormHeading({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <header>
      <h1 className="text-xl font-semibold tracking-tight max-[343px]:text-lg sm:text-2xl">{title}</h1>
      <p className="mt-2 text-sm text-muted">{children}</p>
    </header>
  );
}

/** A Versus game's settings and the button that saves them: to make a challenge, or to change one. They
 *  are also kept for the next challenge. */
export function ChallengeForm({
  initial,
  action,
  busy,
  leaving = false,
  onSave,
  onCancel,
}: {
  initial: GameSettings;
  action: string;
  /** What the button says meanwhile. */
  busy: string;
  /** Saved, and the next page is on its way: the button stays busy until it is here. */
  leaving?: boolean;
  onSave: (settings: GameSettings) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(() => cloneSettings(initial));
  const problem = validateSettings(draft);
  const save = useMutation({
    networkMode: "always", // offline it fails and says so, rather than waiting to go through by surprise
    mutationFn: () => {
      saveChallengeSettings(draft);
      return onSave(draft);
    },
  });
  const working = save.isPending || leaving;
  const trouble = problem ?? (save.isError ? errorMessage(save.error) : null);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem && !working) save.mutate();
      }}
    >
      <div className="mt-10">
        <ChallengeSettings settings={draft} onChange={setDraft} />
      </div>
      <ActionBar
        note={
          // What is wrong, or the way back to the standard settings.
          (trouble || !isStandard(draft)) && (
            <div className="flex items-center justify-between gap-4">
              <p role="alert" className="text-danger">
                {trouble}
              </p>
              {!isStandard(draft) && (
                <Button variant="link" className="h-5 shrink-0 px-0" onClick={() => setDraft(cloneSettings(STANDARD))}>
                  Reset
                </Button>
              )}
            </div>
          )
        }
      >
        <div className="flex gap-3">
          <Button type="submit" variant="primary" className="h-11 flex-1" disabled={!!problem} busy={working}>
            {working ? busy : action}
          </Button>
          {onCancel && (
            <Button className="h-11" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </ActionBar>
    </form>
  );
}

/** Where a Versus game begins: its settings, and the button that makes a link to send. Reached from the
 *  header, and open to anyone, with an account or not.
 *
 *  It waits for neither Clerk nor the network (`api` waits for Clerk when the button is
 *  pressed), only for this browser's last settings, which the server cannot know. Until then the
 *  form is laid out unseen, so that nothing moves when it shows. */
export function NewChallengeView() {
  const router = useRouter();
  const [leaving, leave] = useTransition();
  // Whether this page is still the one on screen when the link is ready (left pages stay mounted).
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const inBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return (
    <NarrowPage fromTop className={FORM_WIDTH}>
      <FormHeading title="Start a Versus game">Same problems, same time. Most solved wins.</FormHeading>
      <div key={String(inBrowser)} className={inBrowser ? "appear" : "invisible"}>
        <ChallengeForm
          initial={inBrowser ? readChallengeSettings() : STANDARD}
          action="Create challenge link"
          busy="Creating…"
          leaving={leaving}
          onSave={async (settings) => {
            const { code, token } = await api<Challenge & { token: string | null }>("/challenges", { method: "POST", body: { settings }, signal: AbortSignal.timeout(10_000) });
            if (token) saveToken(code, token); // no account: this is what makes them the host
            // Scrolled as it is: the next page is about as tall, so its button comes up near this one.
            if (here.current) leave(() => router.push(`/challenge/${code}`, { scroll: false }));
          }}
        />
      </div>
    </NarrowPage>
  );
}
