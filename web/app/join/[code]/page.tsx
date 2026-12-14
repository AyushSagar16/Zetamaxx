import { Suspense } from "react";
import { JoinSkeleton, JoinView } from "@/components/views/JoinView";

export const metadata = { title: "Join a group · Zetamaxx" };

// The invite code is only known at request time, so the view that reads it renders inside Suspense.
export default function JoinPage() {
  return (
    <Suspense fallback={<JoinSkeleton />}>
      <JoinView />
    </Suspense>
  );
}
