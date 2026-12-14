"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { Skeleton } from "@/components/Skeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FlameIcon } from "@/components/ui/icons";
import { displayName } from "@/components/UserLink";
import { ApiError, api, errorMessage } from "@/lib/api";
import { groupAddress } from "@/lib/groups";
import { useMe } from "@/lib/hooks";
import type { GroupSummary, InvitePreview } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The page's one call to action: the app's `primary` button (white on the dusty blue), as wide
 *  as the card above it. Its corners are the card's, not
 *  a button's: with tighter corners the filled shape reaches further into its own corners than
 *  the card does, and looks the wider of the two though they are the same width. And it is a pixel
 *  narrower than the card on each side, on purpose: a solid shape beside a white one with a
 *  faint edge still reads as the larger at equal widths. */
const JOIN = cn(buttonVariants({ variant: "primary", size: "md" }), "mx-px h-11 w-[calc(100%-2px)] rounded-card");

/** A group's mark is the first letter of its name: the whole character, where it is made of
 *  several (an emoji, a letter with its accent). */
function monogram(name: string) {
  const trimmed = name.trim();
  const first = typeof Intl.Segmenter === "function" ? new Intl.Segmenter().segment(trimmed)[Symbol.iterator]().next().value?.segment : [...trimmed][0];
  return (first ?? "").toUpperCase();
}

/** The page's frame: one narrow column between the header and the footer, a little above the
 *  middle (more room is kept under it than over it): dead centre reads as too low. */
function Frame({ children, busy = false }: { children: ReactNode; busy?: boolean }) {
  return (
    <main className="mx-auto flex w-full max-w-content flex-1 flex-col items-center justify-center px-4 pb-24 pt-8" aria-busy={busy || undefined}>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}

/** One of the three figures across the top of the card. */
function Figure({ value, label, children }: { value: string; label: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 px-2 text-center">
      <p className="nums flex items-center justify-center gap-1.5 text-xl font-semibold">
        {children}
        {value}
      </p>
      <p className="mt-0.5 truncate text-xs text-muted">{label}</p>
    </div>
  );
}

/** Placeholder for the invite page, laid out like the page itself. */
export function JoinSkeleton() {
  return (
    <Frame busy>
      <div className="flex flex-col items-center" aria-hidden="true">
        <Skeleton className="h-14 w-14 rounded-2xl" />
        <Skeleton className="mt-5 h-4 w-36" />
        <Skeleton className="mt-2 h-9 w-56" />
      </div>
      <Skeleton className="mt-8 h-72 rounded-card" />
      <Skeleton className="mt-4 h-11" />
    </Frame>
  );
}

/** What an invite link opens: who is in the group and how they stand, and the way in. Made for
 *  someone who has never seen the site: it says what the group is, shows the top of its
 *  leaderboard, and asks for an account only on the button. */
export function JoinView() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me, isLoaded, isSignedIn } = useMe();
  // The group's page is on the player's own profile. Someone signed in always has one by the
  // time this page is past its placeholder; the home page stands in if their account failed to load.
  const pageOf = (groupId: string) => (me ? groupAddress(me.username, groupId) : "/");
  const invite = useQuery({
    // Keyed by sign-in state so "already a member" (and the members' full names) are asked for
    // again after signing in.
    queryKey: ["invite", code, isSignedIn],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(code)}`),
    enabled: isLoaded,
  });
  const join = useMutation({
    mutationFn: () => api<{ group_id: string; name: string }>(`/invites/${encodeURIComponent(code)}/join`, { method: "POST" }),
    onSuccess: ({ group_id, name }) => {
      // On the list of groups at once, so the page this goes to opens on the group and not on
      // the first of a list read before it was joined. Everything is then read again.
      queryClient.setQueryData<{ groups: GroupSummary[] }>(["groups"], (old) =>
        old && !old.groups.some((group) => group.id === group_id)
          ? { groups: [...old.groups, { id: group_id, name, member_count: (invite.data?.group.member_count ?? 0) + 1 }] }
          : old,
      );
      void queryClient.invalidateQueries();
      router.push(pageOf(group_id));
    },
  });

  if (!isLoaded || invite.isPending) return <JoinSkeleton />;

  if (invite.isError) {
    const missing = invite.error instanceof ApiError && invite.error.status === 404;
    return (
      <Frame>
        <div className="text-center">
          <h1 className="text-xl font-semibold tracking-tight">{missing ? "This invite link doesn't work" : "Couldn't load this invite"}</h1>
          <p className="mt-2 text-sm text-muted">
            {missing ? "The group may be gone, or the link may be incomplete. Ask whoever sent it to send it again." : errorMessage(invite.error)}
          </p>
          <Link href="/" className={cn(buttonVariants({ variant: "secondary" }), "mt-6")}>
            Play a game
          </Link>
        </div>
      </Frame>
    );
  }

  const { group, top, already_member } = invite.data;
  const others = group.member_count - top.length;
  // Clerk returns here after sign-up or sign-in, where the button becomes "Join group".
  const back = `redirect_url=${encodeURIComponent(`/join/${code}`)}`;

  return (
    <Frame>
      <div className="fade-in">
        <header className="flex flex-col items-center text-center">
          {/* The group's own mark: its initial on a tinted tile. Not its members' pictures, which
              would read as the group's. They are in the leaderboard below, where they belong. */}
          <div aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-2xl font-semibold text-accent-ink">
            {monogram(group.name)}
          </div>
          <p className="mt-5 text-sm text-muted">{already_member ? "You're already in" : "You're invited to join"}</p>
          <h1 className="mt-1 max-w-full text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{group.name}</h1>
        </header>

        <Card className="mt-8">
          <div className="grid grid-cols-3 divide-x divide-border">
            <Figure value={`${group.member_count}`} label={group.member_count === 1 ? "member" : "members"} />
            <Figure value={`${group.streak}`} label="day streak">
              <FlameIcon className={cn("h-3.5 w-3.5", group.streak > 0 ? "text-accent-ink" : "text-muted")} />
            </Figure>
            <Figure value={group.record == null ? "–" : `${group.record}`} label="group record" />
          </div>

          <h2 className="mt-5 border-t border-border pt-4 text-xs font-medium text-muted">Leaderboard</h2>
          <ol className="-mb-1 mt-1">
            {top.map(({ user, pb }) => (
              <li key={user.username} className="flex items-center gap-3 py-2">
                <span className="nums w-4 shrink-0 text-center text-sm text-muted">
                  <span className="sr-only">Rank </span>
                  {pb == null ? "–" : 1 + top.filter((other) => (other.pb ?? -1) > pb).length}
                </span>
                <Avatar user={user} size={28} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{displayName(user)}</span>
                <span className="nums text-lg font-semibold">{pb ?? "–"}</span>
              </li>
            ))}
          </ol>
          {others > 0 && (
            <p className="mt-2 text-xs text-muted">
              and <span className="nums">{others}</span> more
            </p>
          )}
        </Card>

        <div className="mt-4">
          {already_member ? (
            <Link href={pageOf(group.id)} className={JOIN}>
              Open group
            </Link>
          ) : isSignedIn ? (
            <Button className={JOIN} disabled={join.isPending || join.isSuccess} onClick={() => join.mutate()}>
              {join.isPending || join.isSuccess ? "Joining…" : "Join group"}
            </Button>
          ) : (
            <>
              <Link href={`/sign-up?${back}`} className={JOIN}>
                Sign up to join
              </Link>
              <p className="mt-3 text-center text-sm text-muted">
                Already have an account?{" "}
                <Link href={`/sign-in?${back}`} className="text-accent-ink underline-offset-4 hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
          {join.isError && (
            <p className="mt-3 text-center text-sm text-danger" role="alert">
              {errorMessage(join.error)}
            </p>
          )}
        </div>

        {/* For someone who followed a link here and has never seen the site. */}
        {!isSignedIn && (
          <p className="mx-auto mt-8 max-w-xs text-center text-xs leading-5 text-muted">
            Zetamaxx is a two-minute arithmetic drill: your score is how many problems you solve.{" "}
            <Link href="/" className="text-accent-ink underline-offset-4 hover:underline">
              Try a game first
            </Link>
          </p>
        )}
      </div>
    </Frame>
  );
}
