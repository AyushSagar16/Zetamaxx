import type { Metadata } from "next";
import { NewChallengeView } from "@/components/views/NewChallengeView";

export const metadata: Metadata = { title: "Start a Versus game · Zetamaxx" };

export default function NewChallengePage() {
  return <NewChallengeView />;
}
