import type { ReactNode } from "react";

/** The narrow, scrolling page shown before a race is loaded; the analysis itself fills the window. */
export function StartScreen({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Race splits</h1>
      {children}
    </main>
  );
}
