import { Suspense } from "react";
import { RaceViewer } from "@/components/RaceViewer";
import { ChoicesPlaceholder } from "@/components/StartChooser";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Race splits</h1>
      {/* The viewer reads the query string, which a prerendered page only knows in the browser. */}
      <Suspense fallback={<ChoicesPlaceholder />}>
        <RaceViewer />
      </Suspense>
    </main>
  );
}
