import type { Metadata } from "next";
import { Suspense } from "react";
import { RacePlanner } from "@/components/plan/RacePlanner";

export const metadata: Metadata = { title: "Plan a race" };

export default function PlanPage() {
  return (
    // The planner reads the query string, which a prerendered page only knows in the browser.
    <Suspense>
      <RacePlanner />
    </Suspense>
  );
}
