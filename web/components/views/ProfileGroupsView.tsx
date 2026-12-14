"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PlusIcon } from "@/components/FriendButton";
import { NewGroupDialog } from "@/components/GroupDialogs";
import { GroupPanel, GroupSkeleton } from "@/components/GroupPanel";
import { ErrorNote } from "@/components/layout";
import { useOwnPage, useProfile } from "@/components/ProfileLayout";
import { CARD_MIN_FILL, Skeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toasts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import type { GroupSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The list of groups beside one group's page: a narrow column from `md`, above it on a phone. */
const LAYOUT = "grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]";

/** The sidebar: no card, only a rule between it and the group. From `md` the rule is down its
 *  right side, as tall as the group beside it; on a phone it is under the list. */
const SIDEBAR = "border-b border-border pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-4";

/** Its heading, in line with the names under it (a line's own padding is 8px). */
const SIDEBAR_TITLE = "mb-2 px-2 text-sm font-medium text-muted";

/** The Groups page of a player's own profile. Anyone else who opens it (it is not linked for
 *  them) is sent to the profile's overview. */
export function ProfileGroupsView() {
  const page = useOwnPage();
  const username = useProfile().stats.data?.user.username;
  if (page === "own" && username) return <OwnGroups username={username} />;
  if (page === "away") return null;
  return <ProfileGroupsSkeleton />;
}

/** Placeholder for the groups page, laid out like the page itself. */
export function ProfileGroupsSkeleton() {
  return (
    <div className={LAYOUT} aria-hidden="true">
      <div className={SIDEBAR}>
        <h2 className={SIDEBAR_TITLE}>Groups</h2>
        <div className="space-y-2 px-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-7" />
          ))}
        </div>
      </div>
      <div className="space-y-4">
        <Skeleton className="h-9 w-48" />
        <GroupSkeleton />
      </div>
    </div>
  );
}

/** A line of the sidebar: a group, or "New group" after the last of them. */
const ROW = "flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm transition-colors duration-150";

/** The player's groups down the side, with the button that starts one, and the chosen group
 *  beside them. Which group is chosen is in the address ("?g="), so a group can be linked to,
 *  reloaded and come back to; with none named, or one the player is not in, it is the first. */
function OwnGroups({ username }: { username: string }) {
  const pathname = usePathname();
  const asked = useSearchParams().get("g");
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api<{ groups: GroupSummary[] }>("/groups") });

  // The address is changed in place, as the match history does: the router keeps
  // `useSearchParams` in step with it. Choosing a group is a new history entry, so Back
  // returns to the one before.
  const show = useCallback(
    (groupId: string | null, how: "push" | "replace" = "push") => {
      const address = groupId ? `${pathname}?g=${groupId}` : pathname;
      if (how === "push") window.history.pushState(null, "", address);
      else window.history.replaceState(null, "", address);
    },
    [pathname],
  );

  const list = groups.data?.groups ?? [];
  const current = list.find((group) => group.id === asked) ?? list[0];
  const currentId = current?.id;
  const currentName = current?.name;
  const onLeft = useCallback(
    (left: boolean) => {
      if (!currentId) return;
      // Off the list at once, which takes its page away with it: nothing then asks again for a
      // group that is closed to us. The list itself reloads afterwards.
      queryClient.setQueryData<{ groups: GroupSummary[] }>(["groups"], (old) =>
        old ? { groups: old.groups.filter((group) => group.id !== currentId) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["groups"] });
      // What was read of the group goes too, once its page has: joined again, it starts afresh.
      setTimeout(() => queryClient.removeQueries({ queryKey: ["group", currentId] }), 0);
      show(null, "replace");
      toast(left ? `You left ${currentName}` : `You are no longer in ${currentName}`);
    },
    [currentId, currentName, queryClient, show, toast],
  );

  // An address that names a group the player is not in (a link kept from before they left) is
  // put right, once the list is known to be current.
  const stale = asked !== null && groups.data !== undefined && !groups.isFetching && !list.some((group) => group.id === asked);
  useEffect(() => {
    if (stale) show(null, "replace");
  }, [stale, show]);

  if (groups.isPending) return <ProfileGroupsSkeleton />;
  // A list already on the page stays there when reading it again fails.
  if (!groups.data) {
    return (
      <div className="flex flex-col items-center">
        <ErrorNote>{errorMessage(groups.error)}</ErrorNote>
        <Button onClick={() => groups.refetch()} disabled={groups.isFetching}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className={LAYOUT}>
      <div className={SIDEBAR}>
        <h2 className={SIDEBAR_TITLE}>Groups</h2>
        {/* The last line is not a group but the way to start one. */}
        <nav aria-label="Your groups">
          <ul>
            {list.map((group) => (
              <li key={group.id}>
                <button
                  type="button"
                  aria-current={group.id === currentId ? "true" : undefined}
                  onClick={() => group.id !== currentId && show(group.id)}
                  // The chosen one is tinted in the accent, as chosen things are elsewhere.
                  className={cn(ROW, "justify-between text-muted hover:bg-border/40 hover:text-text aria-[current=true]:bg-accent/10 aria-[current=true]:font-medium aria-[current=true]:text-accent-ink")}
                >
                  <span className="truncate">{group.name}</span>
                  <span className="nums shrink-0 text-xs font-normal opacity-80" title={`${group.member_count} ${group.member_count === 1 ? "member" : "members"}`}>
                    {group.member_count}
                    <span className="sr-only">{group.member_count === 1 ? " member" : " members"}</span>
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => setCreating(true)} aria-haspopup="dialog" className={cn(ROW, "text-muted hover:bg-border/40 hover:text-text")}>
                <PlusIcon />
                New group
              </button>
            </li>
          </ul>
        </nav>
      </div>

      {/* min-w-0: a grid column is otherwise as wide as its longest name, and pushes past the screen. */}
      <div className="min-w-0">
        {current ? (
          // A new panel for each group: nothing one group chose (its board, its chart) carries over.
          <GroupPanel key={current.id} groupId={current.id} name={current.name} myUsername={username} onLeft={onLeft} />
        ) : (
          // Down to the bottom of the window beside the sidebar, its words in the middle; on a
          // phone, under the sidebar, only as tall as what it says.
          <Card className={cn("flex flex-col items-center justify-center px-6 py-12 text-center sm:py-12", CARD_MIN_FILL)}>
            <h2 className="text-base font-semibold">No groups yet</h2>
            <p className="mt-2 max-w-sm text-sm text-muted">
              A group is a leaderboard you share with a few people: a class, a team, some friends. Start one and send its link; to join
              someone else&apos;s, open the link they send you.
            </p>
            <Button variant="primary" onClick={() => setCreating(true)} aria-haspopup="dialog" className="mt-6">
              <PlusIcon />
              New group
            </Button>
          </Card>
        )}
      </div>

      <NewGroupDialog open={creating} onOpenChange={setCreating} onCreated={(group) => show(group.id)} />
    </div>
  );
}
