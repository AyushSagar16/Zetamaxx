"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useEffect } from "react";
import { Avatar } from "@/components/Avatar";
import { FriendButton, useFriends } from "@/components/FriendButton";
import { ProfileHeaderSkeleton } from "@/components/Skeleton";
import { Badge } from "@/components/ui/badge";
import { tabsListClass, tabsTriggerClass } from "@/components/ui/tabs";
import { displayName } from "@/components/UserLink";
import { ApiError, api, errorMessage } from "@/lib/api";
import { FRIENDS, GROUPS } from "@/lib/features";
import { formatLocalDateTime } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import type { Stats } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The player a profile page is about. Every page under /u/{username} reads the same cached
 *  stats, so only the first one on screen fetches them. */
export function useProfile() {
  const { username } = useParams<{ username: string }>();
  const stats = useQuery({ queryKey: ["stats", username], queryFn: () => api<Stats>(`/users/${username}/stats`) });
  const { me, isLoaded, isSignedIn } = useMe();
  // The stats can have been fetched a moment before the session was ready, and then say "not
  // you" about your own profile; the signed-in player's own name settles it.
  const isSelf = !!stats.data && (stats.data.is_self || me?.username === stats.data.user.username);
  return { username, stats, isSelf, me, isLoaded, isSignedIn };
}

/** For a page that is on a player's own profile only (friends, groups; `on` is its feature
 *  flag). Says whether this is that player ("own"), is not ("away": the visitor is being sent
 *  to the profile's overview, or the player does not exist and the header says so), or is not
 *  known yet ("wait"). */
export function useOwnPage(on: boolean): "own" | "away" | "wait" {
  const { username: asked, stats, isSelf, me, isLoaded, isSignedIn } = useProfile();
  const router = useRouter();
  const username = stats.data?.user.username;
  const own = on && isSelf;
  // Known to be a visitor before the profile has even loaded: signed out, or signed in as
  // someone else. They leave at once, without a glimpse of the page's placeholder.
  const stranger = isLoaded && (!isSignedIn || (me !== undefined && me.username.toLowerCase() !== asked.toLowerCase()));
  // Otherwise wait for the profile and the session before deciding it is someone else's.
  const elsewhere = !own && (stranger || (username !== undefined && isLoaded));
  const overview = `/u/${username ?? asked}`;
  useEffect(() => {
    if (elsewhere) router.replace(overview);
  }, [elsewhere, overview, router]);
  if (own) return "own";
  return stats.isError || elsewhere ? "away" : "wait";
}

type Tab = "overview" | "games" | "friends" | "groups";
const TAB_LABELS: Record<Tab, string> = { overview: "Overview", games: "Games", friends: "Friends", groups: "Groups" };

/** The profile's pages: /u/{username}, /u/{username}/games and, on a player's own profile,
 *  /u/{username}/friends and /u/{username}/groups. `requests` is the number of friend requests
 *  waiting for an answer. */
function Tabs({ username, tabs, requests }: { username: string; tabs: Tab[]; requests: number }) {
  const current = useSelectedLayoutSegment() ?? "overview";
  return (
    // Links between pages, not a tab widget: they only borrow the tabs' look.
    <nav aria-label="Profile sections" className={cn(tabsListClass, "mb-6")}>
      {tabs.map((tab) => (
        <Link
          key={tab}
          href={tab === "overview" ? `/u/${username}` : `/u/${username}/${tab}`}
          // The header above stays where it is, so the page should too.
          scroll={false}
          aria-current={tab === current ? "page" : undefined}
          className={tabsTriggerClass}
        >
          {/* As wide as its bold form whether or not it is the current one (the unseen copy
              underneath holds the width), so choosing a tab does not nudge the others. */}
          <span
            data-label={TAB_LABELS[tab]}
            className="flex flex-col items-center after:invisible after:h-0 after:overflow-hidden after:font-medium after:content-[attr(data-label)]"
          >
            {TAB_LABELS[tab]}
          </span>
          {tab === "friends" && requests > 0 && (
            <Badge variant="count">
              <span className="sr-only">Requests waiting: </span>
              {requests}
            </Badge>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** What every profile page shares: who the player is, and the tabs. An unknown player is
 *  reported here; the page below then shows nothing. */
export function ProfileHeader() {
  const { username, stats: overview, isSelf, me, isSignedIn } = useProfile();
  // Friends are a page of a player's own profile only; nobody else sees a friends list.
  const ownFriends = FRIENDS && isSelf;
  const friends = useFriends(ownFriends);

  if (overview.isPending) return <ProfileHeaderSkeleton />;
  if (overview.isError) {
    const missing = overview.error instanceof ApiError && overview.error.status === 404;
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-semibold">{missing ? "No such player" : "Couldn't load this profile"}</h1>
        <p className="mt-2 text-sm text-muted">{missing ? `Nobody here is called “${username}”` : errorMessage(overview.error)}</p>
      </div>
    );
  }

  const stats = overview.data;
  const user = stats.user;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar user={user} size={64} />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight" title={displayName(user)}>
              {displayName(user)}
            </h1>
            {/* One line from the small breakpoint up. On a phone the two halves get a line each:
                on one line, a longer username would push the time off the end. */}
            <p className="text-sm text-muted sm:truncate">
              <span className="block truncate sm:inline">@{user.username}</span>
              {stats.last_played && (
                <>
                  <span className="max-sm:hidden"> · </span>
                  <span className="block truncate sm:inline">last played {formatLocalDateTime(stats.last_played)}</span>
                </>
              )}
            </p>
          </div>
        </div>
        {FRIENDS && !isSelf && isSignedIn && me && <FriendButton username={user.username} />}
      </div>
      <Tabs
        username={user.username}
        // Friends and groups are pages of a player's own profile only.
        tabs={["overview", "games", ...(ownFriends ? (["friends"] as const) : []), ...(GROUPS && isSelf ? (["groups"] as const) : [])]}
        requests={friends.data?.incoming.length ?? 0}
      />
    </>
  );
}
