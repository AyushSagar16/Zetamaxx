import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileHeader } from "@/components/ProfileLayout";
import { RequestTime } from "@/components/RequestTime";
import { ProfileHeaderSkeleton } from "@/components/Skeleton";
import { PageShell } from "@/components/layout";
import { SITE_CARD } from "@/lib/site";

// What a chat writes beside the card of a profile (opengraph-image.tsx, next to this file), on
// any of its pages. Only the address is read: the figures are on the card.
export async function generateMetadata({ params }: LayoutProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  return {
    openGraph: {
      ...SITE_CARD,
      title: `${username} on Zetamaxx`,
      description: `See ${username}'s record, recent scores and every game they've played on Zetamaxx.`,
    },
  };
}

// The header and tabs shared by the profile's pages, with the page underneath. The username is
// only known at request time, so what reads it renders inside Suspense. The page is not inside
// that boundary: it must always be rendered, or Next cannot check it in development.
export default function Layout({ children }: LayoutProps<"/u/[username]">) {
  return (
    <PageShell>
      <RequestTime />
      <Suspense fallback={<ProfileHeaderSkeleton />}>
        <ProfileHeader />
      </Suspense>
      {children}
    </PageShell>
  );
}
