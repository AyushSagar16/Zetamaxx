"use client";

import { useState } from "react";
import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarColour, initialsOf } from "@/lib/avatar";
import type { UserBrief } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = { user: UserBrief; size?: number; className?: string };

/** How long a picture may take before the initials stand in for it. Shorter than that and the
 *  circle is simply empty until the picture is there, so a picture never flashes initials first. */
const FALLBACK_DELAY = 600;

/** The user's Clerk picture, or an initials circle when it is missing, slow or fails to load. */
export function Avatar({ user, size = 32, className }: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = user.avatar_url && user.avatar_url !== failedUrl ? user.avatar_url : null;

  return (
    <AvatarRoot
      // A new picture (or none) starts over: the circle would otherwise remember the last one loaded.
      key={url ?? ""}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }}
      // The picture's border is on the circle around it, so it is there from the start and the
      // picture arrives inside it. Initials alone have no border.
      className={cn(url && "border border-border", className)}
    >
      {url && (
        // Remote avatars come from Clerk's CDN; a plain <img> keeps them out of the image optimizer.
        <AvatarImage
          src={url}
          alt=""
          className="border-0"
          onLoadingStatusChange={(status) => {
            if (status === "error") setFailedUrl(url);
          }}
        />
      )}
      <AvatarFallback delay={url ? FALLBACK_DELAY : 0} style={{ backgroundColor: avatarColour(user.username) }}>
        {initialsOf(user)}
      </AvatarFallback>
    </AvatarRoot>
  );
}
