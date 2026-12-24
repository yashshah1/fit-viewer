import Link from "next/link";
import type { ReactNode } from "react";

/** The narrow, scrolling page shown before a race is loaded; the analysis itself fills the window. */
export function StartScreen({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6">
        <h1 className="text-2xl font-bold tracking-tight">Race splits</h1>
        <Link href="/plan" className="text-sm text-zinc-600 underline underline-offset-2 dark:text-zinc-400">
          Plan a race
        </Link>
      </div>
      {children}
    </main>
  );
}
