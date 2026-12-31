import Link from "next/link";
import type { ReactNode } from "react";

/** The narrow, scrolling page shown before a race is loaded; the analysis itself fills the window. */
export function StartScreen({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6">
        <h1 className="text-2xl font-bold tracking-tight">Race splits</h1>
        <div className="flex gap-4 text-sm text-zinc-600 dark:text-zinc-400">
          <Link href="/compare" className="underline underline-offset-2">
            Compare races
          </Link>
          <Link href="/plan" className="underline underline-offset-2">
            Plan a race
          </Link>
        </div>
      </div>
      {children}
    </main>
  );
}
