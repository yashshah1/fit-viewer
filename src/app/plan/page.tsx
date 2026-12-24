import type { Metadata } from "next";
import { RacePlanner } from "@/components/plan/RacePlanner";

export const metadata: Metadata = { title: "Plan a race" };

export default function PlanPage() {
  return <RacePlanner />;
}
