import type { Metadata } from "next";
import { NewChallengeView } from "@/components/views/NewChallengeView";

export const metadata: Metadata = { title: "Start a 1v1 · Zetamaxx" };

export default function NewChallengePage() {
  return <NewChallengeView />;
}
