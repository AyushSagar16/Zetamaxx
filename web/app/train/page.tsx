import type { Metadata } from "next";
import { TrainView } from "@/components/views/TrainView";

export const metadata: Metadata = { title: "Training · Zetamaxx" };

export default function TrainPage() {
  return <TrainView />;
}
