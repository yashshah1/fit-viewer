import type { Metadata } from "next";
import { Suspense } from "react";
import { RaceComparer } from "@/components/compare/RaceComparer";

export const metadata: Metadata = { title: "Compare races" };

export default function ComparePage() {
  return (
    // The page reads the query string, which a prerendered page only knows in the browser.
    <Suspense>
      <RaceComparer />
    </Suspense>
  );
}
