import { Suspense } from "react";
import { ProfileGroupsSkeleton, ProfileGroupsView } from "@/components/views/ProfileGroupsView";

export const metadata = { title: "Groups · Zetamaxx" };

export default function ProfileGroupsPage() {
  return (
    <Suspense fallback={<ProfileGroupsSkeleton />}>
      <ProfileGroupsView />
    </Suspense>
  );
}
