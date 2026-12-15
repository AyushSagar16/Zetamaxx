"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CheckIcon, PlusIcon } from "@/components/FriendButton";
import { GameFeed } from "@/components/GameFeed";
import { AddMember, useChartMembers } from "@/components/charts/ChartMembers";
import { ConfirmDialog, InviteLinkDialog, RenameGroupDialog } from "@/components/GroupDialogs";
import { ErrorNote, TitledCard } from "@/components/layout";
import { RANGE_OPTIONS, Segmented } from "@/components/Segmented";
import { Skeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toasts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DotsIcon, FlameIcon } from "@/components/ui/icons";
import { displayName } from "@/components/UserLink";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatAgo, formatLocalDateTime, viewerLocal } from "@/lib/format";
import { inviteLink, rankMembers, type Board, type RankedMember } from "@/lib/groups";
import type { GroupDetail, GroupSeries, RangeKey } from "@/lib/types";
import { cn } from "@/lib/utils";

const OverlayChart = dynamic(() => import("@/components/charts/OverlayChart").then((m) => m.OverlayChart), {
  ssr: false,
  loading: () => <div className="h-74" />,
});

const BOARDS = [
  { value: "all", label: "All time" },
  { value: "week", label: "7 days" },
] as const;
/** The widths of the leaderboard's two columns of figures, shared by its heading and its lines. */
const GAMES_COLUMN = "w-16 shrink-0 text-right";
const SCORE_COLUMN = "w-14 shrink-0 text-right";
/** The room a line's menu button takes, kept on lines that have none. */
const MENU_COLUMN = "w-8 shrink-0 pointer-coarse:w-9";

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card>
      <p className="text-xs text-muted">{label}</p>
      <p className="nums mt-1 text-2xl font-semibold">{value}</p>
      <p className="mt-0.5 truncate text-xs text-muted" title={note}>
        {note}
      </p>
    </Card>
  );
}

/** The group's streak, as a chip beside its name: a flame and the number of days, tinted while
 *  the streak is alive and grey at nought. What it counts is in its tooltip. */
function StreakChip({ streak }: { streak: number }) {
  const meaning =
    streak === 0
      ? "No group streak: a game by anyone in the group starts one"
      : `Group streak: ${streak === 1 ? "1 day" : `${streak} days in a row`} with a game by someone in the group`;
  return (
    <Badge variant={streak > 0 ? "tint" : "quiet"} title={meaning} className="shrink-0">
      <FlameIcon />
      <span className="nums" aria-hidden="true">
        {streak}
      </span>
      <span className="sr-only">{meaning}</span>
    </Badge>
  );
}

/** The group at a glance: the best score anyone in it has made, and how much it played in the
 *  last seven days. (Its streak is the chip beside its name.) */
function Tiles({ group }: { group: GroupDetail }) {
  const members = group.members;
  const record = Math.max(-1, ...members.map((member) => member.pb ?? -1));
  const holders = members.filter((member) => member.pb === record);
  const weekGames = members.reduce((sum, member) => sum + member.week_games, 0);
  const active = members.filter((member) => member.week_games > 0).length;
  return (
    <div className="grid grid-cols-2 gap-4">
      <Tile
        label="Group record"
        value={record < 0 ? "–" : `${record}`}
        note={record < 0 ? "no ranked games yet" : holders.length === 1 ? `by ${displayName(holders[0].user)}` : `by ${holders.length} members`}
      />
      <Tile
        label="Games, 7 days"
        value={`${weekGames}`}
        note={members.length === 1 ? (weekGames === 1 ? "game played" : "games played") : `${active} of ${members.length} members played`}
      />
    </div>
  );
}

/** One line of the leaderboard: the rank, the member, the games they played in the last seven
 *  days, their score on this board and, for anyone else, the menu that removes them. The whole
 *  line is a link to the member's profile. `alone` is a group of one: no rank, and no gap kept
 *  for a menu. */
function MemberRow({
  member,
  board,
  now,
  isMe,
  alone,
  busy,
  onRemove,
}: {
  member: RankedMember;
  board: Board;
  now: number;
  isMe: boolean;
  alone: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  const { user, last_played_at: last, rank, score } = member;
  return (
    <div className="relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors duration-150 hover:bg-bg">
      {!alone && (
        <span className="nums w-5 shrink-0 text-center text-sm text-muted">
          <span className="sr-only">Rank </span>
          {rank ?? "–"}
        </span>
      )}
      <Avatar user={user} size={28} />
      {/* The link's ::after covers the line, so a click anywhere on it opens the profile. */}
      <Link
        href={`/u/${user.username}`}
        title={last ? `Last played ${formatLocalDateTime(viewerLocal(last))}` : undefined}
        className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
      >
        <span className="flex items-baseline gap-2 text-sm font-medium">
          <span className="truncate">{displayName(user)}</span>
          {isMe && <span className="shrink-0 text-xs font-normal text-muted">You</span>}
        </span>
        <span className="block truncate text-xs text-muted">
          {last ? `active ${formatAgo(last, now)}` : "hasn't played yet"}
          {/* On a phone the games column is left out to make room for the name, and its figure is here. */}
          {member.week_games > 0 && <span className="sm:hidden"> · {member.week_games} in 7d</span>}
        </span>
      </Link>
      <span className={cn("nums text-sm text-muted max-sm:hidden", GAMES_COLUMN)}>
        {member.week_games}
        <span className="sr-only"> games in the last 7 days</span>
      </span>
      <span className={cn("nums text-lg font-semibold", SCORE_COLUMN)}>
        <span className="sr-only">{board === "all" ? "Record " : "Best of the last 7 days "}</span>
        {score ?? "–"}
      </span>
      {!isMe ? (
        // Not modal: the page behind still scrolls, and a press elsewhere closes the menu and counts.
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            aria-label={`Options for ${user.username}`}
            // `relative` puts this above the cover of the line's link, so it takes its own clicks.
            render={<Button variant="quiet" size="icon-sm" className="relative shrink-0" />}
          >
            <DotsIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLinkItem render={<Link href="/challenge" />}>Challenge to a 1v1</DropdownMenuLinkItem>
            <DropdownMenuItem variant="danger" disabled={busy} onClick={onRemove}>
              Remove from group
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        !alone && <span className={MENU_COLUMN} aria-hidden="true" />
      )}
    </div>
  );
}

/** How records in the group have grown: the average of everyone's, and a line for each member
 *  the viewer has put on the chart (themselves, to begin with). */
function ChartCard({ groupId, myUsername }: { groupId: string; myUsername: string }) {
  const [range, setRange] = useState<RangeKey>("90d");
  const series = useQuery({
    queryKey: ["group", groupId, "series", range],
    queryFn: () => api<GroupSeries>(`/groups/${groupId}/series?range=${range}`),
    placeholderData: keepPreviousData,
  });
  const chart = useChartMembers(series.data?.members ?? [], myUsername);
  return (
    <TitledCard
      title="Records over time"
      aside={
        // On a phone the two take a line of their own under the title, the field filling what is left.
        <div className="flex items-center gap-2 max-sm:w-full">
          {/* Nobody to add in a group of one; otherwise the field stays, and says so when it has nothing to offer. */}
          {(series.data?.members.length ?? 0) > 1 && <AddMember candidates={chart.candidates} full={chart.full} onAdd={chart.add} />}
          <Segmented label="Range" value={range} options={RANGE_OPTIONS} onChange={setRange} />
        </div>
      }
    >
      {series.data === undefined ? (
        series.isError ? (
          <div className="flex h-74 flex-col items-center justify-center">
            <ErrorNote>{errorMessage(series.error)}</ErrorNote>
            <Button onClick={() => series.refetch()} disabled={series.isFetching}>
              Try again
            </Button>
          </div>
        ) : (
          // As tall as the chart and the line of names under it.
          <Skeleton className="h-74" />
        )
      ) : (
        <div className={cn("transition-opacity duration-150", series.isPlaceholderData && "opacity-60")}>
          <OverlayChart data={series.data} shown={chart.shown} onRemove={chart.remove} />
        </div>
      )}
    </TitledCard>
  );
}

/** Placeholder for a group's page under its name: the two tiles, then a block each for the
 *  leaderboard, the chart's card and the recent games. */
export function GroupSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="grid grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-27.5 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-48 rounded-card" />
      <Skeleton className="h-96 rounded-card" />
      <Skeleton className="h-80 rounded-card" />
    </div>
  );
}

type Window = "rename" | "leave" | "link" | null;

/** One group: its name with its streak and the ways to invite, rename and leave, then its tiles, leaderboard,
 *  chart and recent games. `name` is the name the list of groups has, shown until the group
 *  itself has loaded. `onLeft` runs once the player is out of the group, by their own hand or
 *  someone else's. */
export function GroupPanel({ groupId, name, myUsername, onLeft }: { groupId: string; name: string; myUsername: string; onLeft: (left: boolean) => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [board, setBoard] = useState<Board>("all");
  const [open, setOpen] = useState<Window>(null);
  // One reading of the clock for the whole list, so two rows never disagree about "now".
  const [now] = useState(() => Date.now());
  const feed = `/groups/${groupId}/feed`;
  // Other members change a group too, so it is read again when the tab is come back to.
  const group = useQuery({ queryKey: ["group", groupId], queryFn: () => api<GroupDetail>(`/groups/${groupId}`), refetchOnWindowFocus: true });
  const onError = (error: unknown) => {
    toast(errorMessage(error), "error");
    // Not found: the member, or the group, went while this page was open. Read it again.
    if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: ["group", groupId] });
  };

  // Removed by another member, or the group is gone: back to the groups that are left.
  const gone = group.error instanceof ApiError && group.error.status === 404;
  useEffect(() => {
    if (gone) onLeft(false);
  }, [gone, onLeft]);

  const remove = useMutation({
    mutationFn: (username: string) => api(`/groups/${groupId}/members/${encodeURIComponent(username)}`, { method: "DELETE" }),
    onSuccess: (_, username) => {
      if (username === myUsername) return onLeft(true);
      toast(`Removed ${username} from the group`);
      void queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      void queryClient.invalidateQueries({ queryKey: ["groups"] });
      void queryClient.invalidateQueries({ queryKey: ["games", feed] });
    },
    onError,
  });

  const data = group.data;
  const title = data?.name ?? name;

  // Inviting is copying the group's link: the button that did it says so for a moment.
  const [copied, setCopied] = useState(false);
  const code = data?.invite_code;
  const copyLink = async () => {
    if (!code) return;
    const link = inviteLink(window.location.origin, code);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard is closed to the page (an old browser, a refused permission): the link
      // itself, in a window, to copy by hand.
      setOpen("link");
    }
  };
  const close = (next: boolean) => {
    if (!next) setOpen(null);
  };
  const ranked = data ? rankMembers(data.members, board) : [];
  const alone = data?.members.length === 1;

  return (
    <div className="space-y-4">
      {/* As tall as its buttons, so the name does not move when they arrive. */}
      <div className="flex min-h-9 items-center gap-3">
        {/* The name gives way when there is no room; the chip after it never does. */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <h2 className="truncate text-lg font-semibold tracking-tight" title={title}>
            {title}
          </h2>
          {data && <StreakChip streak={data.streak} />}
        </div>
        {data && (
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="accent" size="sm" onClick={copyLink} title="Copy the group's invite link">
              {copied ? <CheckIcon /> : <PlusIcon />}
              {copied ? "Link copied" : "Invite"}
            </Button>
            {/* Said once, apart from the button, whose own name must not change under a screen reader. */}
            <span role="status" className="sr-only">
              {copied ? "Invite link copied" : ""}
            </span>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger aria-label={`Options for ${title}`} render={<Button variant="quiet" size="icon-sm" />}>
                <DotsIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setOpen("rename")}>Rename group</DropdownMenuItem>
                <DropdownMenuItem variant="danger" onClick={() => setOpen("leave")}>
                  Leave group
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {group.isPending ? (
        <div aria-busy="true" aria-label="Loading group">
          <GroupSkeleton />
        </div>
      ) : !data ? (
        // A group the player is no longer in says nothing: the page is already moving on.
        !gone && (
          <Card className="flex flex-col items-center">
            <ErrorNote>{errorMessage(group.error)}</ErrorNote>
            <Button onClick={() => group.refetch()} disabled={group.isFetching}>
              Try again
            </Button>
          </Card>
        )
      ) : (
        <>
          <Tiles group={data} />

          <TitledCard title="Leaderboard" aside={<Segmented label="Scores from" value={board} options={BOARDS} onChange={setBoard} />}>
            <div aria-hidden="true" className="flex items-center gap-3 text-xs text-muted">
              <span className="flex-1">Member</span>
              <span className={cn("max-sm:hidden", GAMES_COLUMN)}>Games, 7d</span>
              <span className={SCORE_COLUMN}>{board === "all" ? "Record" : "Best, 7d"}</span>
              {!alone && <span className={MENU_COLUMN} />}
            </div>
            <ol className="-mb-2 mt-1">
              {ranked.map((member) => (
                <li key={member.user.username}>
                  <MemberRow
                    member={member}
                    board={board}
                    now={now}
                    isMe={member.user.username === myUsername}
                    alone={alone}
                    busy={remove.isPending}
                    onRemove={() => remove.mutate(member.user.username)}
                  />
                </li>
              ))}
            </ol>
            {/* With nobody to compare with yet, the next line of the board is the way to add someone. */}
            {alone && (
              <Button
                variant="ghost"
                onClick={copyLink}
                className="mt-5 flex h-12 w-full border-dashed border-border font-normal hover:border-muted"
              >
                {copied ? <CheckIcon /> : <PlusIcon />}
                {copied ? "Link copied. Send it to someone to compare" : "Invite someone to compare"}
              </Button>
            )}
          </TitledCard>

          <ChartCard groupId={groupId} myUsername={myUsername} />

          <GameFeed
            path={feed}
            title="Recent games"
            empty="Ranked games by the group's members will show up here."
            records={Object.fromEntries(data.members.map((member) => [member.user.username, member.pb]))}
            now={now}
            stacked
          />

          <RenameGroupDialog group={data} open={open === "rename"} onOpenChange={close} />
          <InviteLinkDialog group={data} open={open === "link"} onOpenChange={close} />
          <ConfirmDialog
            title={`Leave ${data.name}?`}
            confirmLabel="Leave group"
            busy={remove.isPending}
            onConfirm={() => remove.mutate(myUsername)}
            open={open === "leave"}
            onOpenChange={close}
          >
            {alone ? "You are its only member, so the group will be deleted. Your games are kept." : "You will need its invite link to come back."}
          </ConfirmDialog>
        </>
      )}
    </div>
  );
}
