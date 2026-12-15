"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, NetworkError, api } from "./api";
import { newToken, readToken, saveProgress, saveToken, sides, startMoment } from "./challenge";
import { useMe } from "./hooks";
import type { GameSettings } from "./settings";
import type { Challenge } from "./types";

const PLAYER_EVERY = 1000;
/** Someone who has not accepted, and has only the page to read. */
const VISITOR_EVERY = 3000;

/** How long one call may take before it is given up for the next, which goes at once with the same
 *  news and more. A last score has less, because the server waits only 5 seconds for it (FINAL_GRACE
 *  in challenges.py). Each time in a row it is given up the next has twice as long, for a connection
 *  that is only slow. */
const SYNC_LIMIT = 4000;
const LAST_LIMIT = 1500;
/** How long accepting, starting and the like may take before the player is told it failed. */
const ACT_LIMIT = 10_000;

/** A call that ends when its signal does, even if what it is stuck on is not the request itself
 *  (Clerk is asked for a token first). */
function callUntil<T>(signal: AbortSignal, path: string, method: string, body: unknown): Promise<T> {
  const cut = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new NetworkError("No answer in time"))));
  return Promise.race([api<T>(path, { method, body, signal }), cut]);
}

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
  // Whether this page has been told it is a player's, and when the newest answer taken in was asked for.
  const playing = useRef(false);
  const newest = useRef(0);
  // When accepting or starting last went through. A sync sent before that tells of the time before it.
  const actedAt = useRef(0);
  const acting = useRef(false); // one of those is on its way: its answer is the one to show next
  const shown = useRef<GameSettings | undefined>(undefined);
  const counted = useRef({ round: 0, score: 0 }); // this player's score as the server last had it

  /** Takes in an answer about this challenge: from a sync, or from accepting or starting it. */
  const receive = useCallback((next: Challenge, sentAt: number) => {
    const receivedAt = performance.now();
    if (sentAt < newest.current) return; // overtaken by a later one
    setError(null);
    // A player whose session could not be checked this once is answered as a stranger would be.
    // The game is not taken from them for it: the next call says who they are again.
    if (next.role === null && playing.current) return;
    newest.current = sentAt;
    playing.current = next.role !== null;
    setChallenge(next);
    shown.current = next.settings;
    counted.current = { round: next.round, score: sides(next).me?.score ?? 0 };
    const { round } = next;
    const trip = receivedAt - sentAt;
    if (next.role === null || next.starts_in_ms === null || (best.current.round === round && trip >= best.current.trip)) return;
    const moment = startMoment(next.starts_in_ms, sentAt, receivedAt);
    // Once the clock is running it is left alone, so no second is ever shown twice.
    setStart((known) => (known?.round === round && known.moment <= receivedAt ? known : { round, moment }));
    best.current = { round, trip };
  }, []);

  /** One of the calls below: it fails if it takes too long, and its answer is shown before any other. */
  const ask = useCallback(
    async (path: string, method: string, body: object) => {
      const sentAt = performance.now();
      acting.current = true;
      try {
        const next = await callUntil<Challenge & { token?: string }>(AbortSignal.timeout(ACT_LIMIT), `/challenges/${encodeURIComponent(code)}${path}`, method, {
          token: readToken(code),
          ...body,
        });
        if (next.token) saveToken(code, next.token);
        receive(next, sentAt);
        actedAt.current = performance.now();
      } finally {
        acting.current = false;
      }
      syncNow.current();
    },
    [code, receive],
  );

  /** Takes the free seat, starts the game, or asks for a rematch. */
  const act = useCallback(
    (action: "accept" | "start" | "rematch") => {
      if (action === "accept" && !readToken(code)) saveToken(code, newToken());
      // Accepting says which settings were on the page, in case the host has just changed them.
      return ask(`/${action}`, "POST", action === "accept" ? { settings: shown.current } : {});
    },
    [code, ask],
  );

  /** New settings under the same link: the host's, until someone accepts. */
  const changeSettings = useCallback((settings: GameSettings) => ask("", "PATCH", { settings }), [ask]);

  useEffect(() => {
    if (!isLoaded) return;
    playing.current = false; // another player may have signed in, or this one out
    let stopped = false;
    let busy: AbortController | null = null;
    let again = false;
    let givenUp = 0; // calls in a row
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One call at a time: one that is asked for meanwhile follows it.
    const sync = async () => {
      if (busy) {
        again = true;
        return;
      }
      clearTimeout(timer);
      const call = (busy = new AbortController());
      let late = false;
      const limit = setTimeout(
        () => {
          late = true;
          call.abort();
        },
        (mine.current.done ? LAST_LIMIT : SYNC_LIMIT) * 2 ** Math.min(givenUp, 3),
      );
      // After the game too: the opponent may ask for a rematch.
      let wait: number | null = PLAYER_EVERY;
      try {
        const sentAt = performance.now();
        const next = await callUntil<Challenge>(call.signal, `/challenges/${encodeURIComponent(code)}/sync`, "POST", { token: readToken(code), ...mine.current });
        if (stopped) return;
        givenUp = 0;
        if (sentAt >= actedAt.current && !acting.current) receive(next, sentAt);
        if (next.role === null && !playing.current) wait = VISITOR_EVERY;
      } catch (failure) {
        if (stopped) return;
        if (late) {
          givenUp++;
          wait = 0;
        }
        if (!again) setError(failure);
        // Gone, or never there: nothing to wait for. Anything else may pass.
        if (failure instanceof ApiError && failure.status === 404) wait = null;
      } finally {
        clearTimeout(limit);
        busy = null;
      }
      if (again) {
        again = false;
        void sync();
      } else if (wait !== null) {
        timer = setTimeout(() => void sync(), wait);
      }
    };
    // Someone is waiting for this one, so a call that may be stuck is not waited for.
    const now = () => {
      if (!busy) return void sync();
      again = true;
      busy.abort();
    };
    syncNow.current = now;
    void sync();
    // A browser slows the timers of a tab out of sight; catch up the moment it is looked at again.
    const onVisible = () => {
      if (!document.hidden && timer !== undefined) now();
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
    // A tab nobody played in, beside the one that was: the last score is the other one's to give.
    const idle = counted.current.round === round && score < counted.current.score;
    mine.current = { round, score, done: done && !idle };
    saveProgress(code, round, score);
    if (done) syncNow.current();
  }, [code]);

  const refresh = useCallback(() => syncNow.current(), []);

  const startAt = start && start.round === challenge?.round ? start.moment : null;
  return { challenge, error, startAt, report, act, changeSettings, refresh };
}
