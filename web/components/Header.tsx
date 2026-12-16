"use client";

import { ClerkLoading, Show, UserButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { forgetAccount, rememberAccount } from "@/lib/accountHint";
import { accountButtonAppearance } from "@/lib/clerkAppearance";
import { useMe } from "@/lib/hooks";
import { useSettings } from "@/lib/prefs";
import { isStandard } from "@/lib/settings";
import { setSettingsOpen } from "@/lib/settingsDialog";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Logo } from "./Logo";
import { SettingsDialog } from "./SettingsDialog";
import { ThemeToggle } from "./ThemeToggle";

function GearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

/** Same size and weight as the icons Clerk draws in the avatar menu. */
function PersonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="5.25" r="2.5" />
      <path d="M3 13.5c.6-2.3 2.6-3.75 5-3.75s4.4 1.45 5 3.75" />
    </svg>
  );
}

/** Bars, for the admin dashboard: drawn like the icon above. */
function BarsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M3.5 13V9M8 13V3M12.5 13V6.5" />
    </svg>
  );
}

/** The box of the "Sign in" link (a secondary button, 36px tall), for its placeholder. */
const SIGN_IN = "flex h-9 items-center rounded-lg border px-3 font-medium";

/** Stands in for the account control until it is known who is signed in, at the size of what
 *  will replace it, so the settings button beside it does not move. Which of its two shapes
 *  shows is decided in CSS from what this browser remembers (lib/accountHint.ts, and "account
 *  placeholder" in globals.css): a player's account button, or "Sign in". `signedIn` is for when
 *  Clerk has already said someone is signed in: then it is the account button's shape even on a
 *  browser that remembers nobody. */
function AccountPlaceholder({ signedIn = false }: { signedIn?: boolean }) {
  const known = signedIn ? "" : undefined;
  return (
    <span aria-hidden="true" className="flex h-11 items-center">
      <span className="account-wait-chip" data-signed-in={known}>
        <span className="h-7 w-7 shrink-0 animate-pulse rounded-full bg-border/60" />
        <span className="account-wait-name" />
        <span className="account-wait-chevron shrink-0" />
        <span className="account-wait-bar h-3 w-20 animate-pulse rounded bg-border/60" />
      </span>
      {/* The "Sign in" link itself, greyed out: the same box, so the same width whatever the font. */}
      <span className={cn("account-wait-guest", SIGN_IN, "animate-pulse border-transparent bg-border/60 text-transparent")} data-signed-in={known}>
        Sign in
      </span>
    </span>
  );
}

/** Keeps what the browser remembers in step with what is on screen: the account button's name
 *  and width once it is there, and nothing once Clerk says nobody is signed in. */
function useAccountMemory(username: string | undefined) {
  const slot = useRef<HTMLSpanElement>(null);
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => {
    if (isLoaded && !isSignedIn) forgetAccount();
  }, [isLoaded, isSignedIn]);
  useEffect(() => {
    const element = slot.current;
    if (!element || !username) return;
    // Only the real button counts (the placeholder has no <button> in it). It arrives a moment
    // after this runs, and its width can still settle, so both are watched.
    const record = () => {
      if (element.querySelector("button")) rememberAccount(username, element.getBoundingClientRect().width);
    };
    record();
    const resized = new ResizeObserver(record);
    resized.observe(element);
    const changed = new MutationObserver(record);
    changed.observe(element, { childList: true, subtree: true });
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [username, isSignedIn]);
  return slot;
}

// Space before the account chip (or "Sign in"). The settings button has its own padding around
// the icon, so next to it a small gap is enough.
const ACCOUNT_GAP = "ml-0.5";

export function Header() {
  const { me } = useMe();
  const accountSlot = useAccountMemory(me?.username);
  const custom = !isStandard(useSettings());
  return (
    <header className="site-header border-b border-border bg-bg">
      <div className="mx-auto flex h-14 w-full max-w-content items-center justify-between gap-2 px-4">
        <Link href="/" className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <Logo />
          {/* On a phone the account button needs the room, so a signed-in player has the mark alone, as
              does anyone on the narrowest screens
              (data-account: lib/accountHint.ts). */}
          <span className="max-[350px]:sr-only in-data-account:max-[500px]:sr-only">zetamaxx</span>
        </Link>
        <nav className="flex items-center gap-0.5 text-sm" aria-label="Main">
          <Link href="/challenge" title="Start a 1v1" className={cn(buttonVariants({ variant: "ghost" }), "h-9 px-2")}>
            1v1
          </Link>
          <Link href="/train" title="Train your slow problems" className={cn(buttonVariants({ variant: "ghost" }), "h-9 px-2")}>
            Train
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSettingsOpen(true)}
            aria-label={custom ? "Game settings (custom, unranked)" : "Game settings"}
            aria-haspopup="dialog"
            title="Game settings"
            // 36px, the height of "Sign in" beside it.
            className="relative h-9 w-9"
          >
            <GearIcon />
            {/* A dot while the next game will be a custom one. */}
            {custom && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />}
          </Button>
          <ThemeToggle />
          <Show when="signed-in">
            <span ref={accountSlot} className={cn(ACCOUNT_GAP, "flex h-11 items-center")}>
              {/* The avatar menu is the signed-in navigation: profile, account, sign out. */}
              {me ? (
                <UserButton appearance={accountButtonAppearance(me.username)} fallback={<AccountPlaceholder signedIn />}>
                  <UserButton.MenuItems>
                    <UserButton.Link label="Profile" labelIcon={<PersonIcon />} href={`/u/${me.username}`} />
                    {/* For the admin only (ADMIN_USERNAME on the API); the page and its data check again. */}
                    {me.is_admin && <UserButton.Link label="Admin dashboard" labelIcon={<BarsIcon />} href="/admin" />}
                    <UserButton.Action label="manageAccount" />
                    <UserButton.Action label="signOut" />
                  </UserButton.MenuItems>
                </UserButton>
              ) : (
                <AccountPlaceholder signedIn />
              )}
            </span>
          </Show>
          {/* Until Clerk has loaded, nobody knows whether the visitor is signed in. */}
          <ClerkLoading>
            <span className={ACCOUNT_GAP}>
              <AccountPlaceholder />
            </span>
          </ClerkLoading>
          <Show when="signed-out">
            <Link href="/sign-in" className={cn(buttonVariants({ variant: "secondary" }), ACCOUNT_GAP, "h-9 px-3")}>
              Sign in
            </Link>
          </Show>
        </nav>
      </div>
      <SettingsDialog />
    </header>
  );
}
