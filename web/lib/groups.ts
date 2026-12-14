import type { GroupMember, GroupSeries } from "./types";

/** Which score a group's leaderboard goes by: the record, or the best of the last seven days. */
export type Board = "all" | "week";

export type RankedMember = GroupMember & { score: number | null; rank: number | null };

/** A group's members by score, best first. Equal scores share a rank and the next one down
 *  skips (1, 2, 2, 4); someone with no score on this board has no rank and comes last. */
export function rankMembers(members: GroupMember[], board: Board): RankedMember[] {
  const scored = members.map((member) => ({ ...member, score: board === "all" ? member.pb : member.week_best }));
  scored.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.user.username.localeCompare(b.user.username));
  return scored.map((member) => ({
    ...member,
    rank: member.score == null ? null : 1 + scored.filter((other) => (other.score ?? -1) > member.score!).length,
  }));
}

/** The address that invites someone to a group. */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/join/${code}`;
}

/** Where a group is shown: the Groups page of a member's own profile. */
export function groupAddress(username: string, groupId?: string): string {
  return groupId ? `/u/${username}/groups?g=${groupId}` : `/u/${username}/groups`;
}

/** The group's records on one day: each member's record as it stood at the end of that day (by
 *  username; a member with no ranked game yet is left out) and the mean of those records. */
export type RecordDay = { date: string; records: Record<string, number>; avg: number | null };

/** How the members' records grew over a range: a day for its first and last dates and for
 *  every date between on which anyone played, in order. A record only ever rises, and holds
 *  from one day to the next, so a quiet week is a level line, not a gap. */
export function recordDays(series: GroupSeries): RecordDay[] {
  const records = new Map<string, number>();
  const played = new Map<string, [username: string, best: number][]>();
  for (const { user, before, points } of series.members) {
    if (before != null) records.set(user.username, before);
    for (const point of points) played.set(point.date, [...(played.get(point.date) ?? []), [user.username, point.best]]);
  }
  const dates = [...new Set([series.from, series.to, ...played.keys()])].sort();
  return dates.map((date) => {
    for (const [username, best] of played.get(date) ?? []) records.set(username, Math.max(records.get(username) ?? best, best));
    const all = [...records.values()];
    return { date, records: Object.fromEntries(records), avg: all.length ? all.reduce((sum, record) => sum + record, 0) / all.length : null };
  });
}

/** A group's mark is the first letter of its name: the whole character, where it is made of
 *  several (an emoji, a letter with its accent). */
export function monogram(name: string) {
  const trimmed = name.trim();
  const first = typeof Intl.Segmenter === "function" ? new Intl.Segmenter().segment(trimmed)[Symbol.iterator]().next().value?.segment : [...trimmed][0];
  return (first ?? "").toUpperCase();
}
