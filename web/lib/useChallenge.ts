"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "./api";
import { readToken, saveToken, startMoment } from "./challenge";
import { useMe } from "./hooks";
import type { GameSettings } from "./settings";
import type { Challenge } from "./types";

const PLAYER_EVERY = 1000;
/** Someone who has not accepted, and has only the page to read. */
const VISITOR_EVERY = 3000;

/** A challenge, kept in step with the server for as long as the page is open: each call takes this
 *  player's score up and brings the other's down. (This is the one kind of game with network
 *  calls during play. They run beside it; nothing in the game waits for them.) */
export function useChallenge(code: string) {
  const { isLoaded, isSignedIn } = useMe();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [error, setError] = useState<unknown>(null);
  // When the game starts, on this page's clock. Taken from the quickest answer so far: the less
  // time an answer spent on the way, the less there is to guess about when it was written.
  // A rematch has a start of its own, so this goes with its round.
  const [start, setStart] = useState<{ round: number; moment: number } | null>(null);
  const best = useRef({ round: 0, trip: Infinity });
  const mine = useRef({ round: 1, score: 0, done: false });
  const syncNow = useRef(() => {});
  // When accepting or starting last went through. A sync sent before that tells of the time before it.
  const actedAt = useRef(0);
  const shown = useRef<GameSettings | undefined>(undefined);

  /** Takes in an answer about this challenge: from a sync, or from accepting or starting it. */
  const receive = useCallback((next: Challenge, sentAt: number) => {
    const receivedAt = performance.now();
    setError(null);
    setChallenge(next);
    shown.current = next.settings;
    const { round } = next;
    const trip = receivedAt - sentAt;
    if (next.role === null || next.starts_in_ms === null || (best.current.round === round && trip >= best.current.trip)) return;
    const moment = startMoment(next.starts_in_ms, sentAt, receivedAt);
    // Once the clock is running it is left alone, so no second is ever shown twice.
    setStart((known) => (known?.round === round && known.moment <= receivedAt ? known : { round, moment }));
    best.current = { round, trip };
  }, []);

  /** Takes the free seat, starts the game, or asks for a rematch. */
  const act = useCallback(
    async (action: "accept" | "start" | "rematch") => {
      const sentAt = performance.now();
      const next = await api<Challenge & { token?: string }>(`/challenges/${encodeURIComponent(code)}/${action}`, {
        method: "POST",
        // Accepting says which settings were on the page, in case the host has just changed them.
        body: { token: readToken(code), settings: action === "accept" ? shown.current : undefined },
      });
      if (next.token) saveToken(code, next.token);
      receive(next, sentAt);
      actedAt.current = performance.now();
      syncNow.current();
    },
    [code, receive],
  );

  /** New settings under the same link: the host's, until someone accepts. */
  const changeSettings = useCallback(
    async (settings: GameSettings) => {
      const sentAt = performance.now();
      const next = await api<Challenge>(`/challenges/${encodeURIComponent(code)}`, {
        method: "PATCH",
        body: { token: readToken(code), settings },
      });
      receive(next, sentAt);
      actedAt.current = performance.now();
      syncNow.current();
    },
    [code, receive],
  );

  useEffect(() => {
    if (!isLoaded) return;
    let stopped = false;
    let busy = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One call at a time, so answers are never taken in out of order.
    const sync = async () => {
      if (busy) {
        again = true;
        return;
      }
      clearTimeout(timer);
      busy = true;
      // After the game too: the opponent may ask for a rematch.
      let wait: number | null = PLAYER_EVERY;
      try {
        const sentAt = performance.now();
        const next = await api<Challenge>(`/challenges/${encodeURIComponent(code)}/sync`, {
          method: "POST",
          body: { token: readToken(code), ...mine.current },
        });
        if (stopped) return;
        if (sentAt >= actedAt.current) receive(next, sentAt);
        if (next.role === null) wait = VISITOR_EVERY;
      } catch (failure) {
        if (stopped) return;
        setError(failure);
        // Gone, or never there: nothing to wait for. Anything else may pass.
        if (failure instanceof ApiError && failure.status === 404) wait = null;
      } finally {
        busy = false;
      }
      if (again) {
        again = false;
        void sync();
      } else if (wait !== null) {
        timer = setTimeout(() => void sync(), wait);
      }
    };
    syncNow.current = () => void sync();
    void sync();
    // A browser slows the timers of a tab out of sight; catch up the moment it is looked at again.
    const onVisible = () => {
      if (!document.hidden && timer !== undefined) void sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [code, isLoaded, isSignedIn, receive]);

  /** This player's score so far. It goes with the next call; the last one goes at once. */
  const report = useCallback((round: number, score: number, done = false) => {
    mine.current = { round, score, done };
    if (done) syncNow.current();
  }, []);

  const refresh = useCallback(() => syncNow.current(), []);

  const startAt = start && start.round === challenge?.round ? start.moment : null;
  return { challenge, error, startAt, report, act, changeSettings, refresh };
}
