"use client";

import { useState, type ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";

type Pane = "table" | "chart" | "map";

const PANES: { pane: Pane; label: string }[] = [
  { pane: "chart", label: "Chart" },
  { pane: "map", label: "Map" },
  { pane: "table", label: "Table" },
];

type Props = {
  header: ReactNode;
  table: ReactNode;
  map: ReactNode;
  chart: ReactNode;
  /** The table shrinks to its expand button and the map and chart take the width. */
  isTableCollapsed: boolean;
};

/**
 * The analysis fills the window and the page never scrolls, so the table, map and chart are always
 * on screen together; each pane scrolls on its own. A phone has room for one pane, picked by tabs.
 */
export function Cockpit({ header, table, map, chart, isTableCollapsed }: Props) {
  const [phonePane, setPhonePane] = useState<Pane>("chart");
  const visibility = (pane: Pane) => (phonePane === pane ? "flex" : "hidden lg:flex");

  return (
    <main className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 flex-col gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        {header}
        <div role="tablist" aria-label="Pane" className="flex gap-1 text-sm lg:hidden">
          {PANES.map(({ pane, label }) => (
            <button
              key={pane}
              type="button"
              role="tab"
              aria-selected={phonePane === pane}
              onClick={() => setPhonePane(pane)}
              className={classMerge(
                "rounded-md px-3 py-1",
                phonePane === pane ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-400",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      <div
        className={classMerge(
          "grid min-h-0 flex-1 gap-4 p-4",
          isTableCollapsed ? "lg:grid-cols-[auto_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]",
        )}
      >
        <section aria-label="Table" className={classMerge(visibility("table"), "min-h-0 flex-col")}>
          {table}
        </section>
        <div className={classMerge(phonePane === "table" ? "hidden lg:flex" : "flex", "min-h-0 flex-col gap-4")}>
          <section aria-label="Map" className={classMerge(visibility("map"), "relative min-h-[180px] flex-[2] flex-col")}>
            {map}
          </section>
          <section aria-label="Chart" className={classMerge(visibility("chart"), "min-h-0 flex-[3] flex-col gap-2")}>
            {chart}
          </section>
        </div>
      </div>
    </main>
  );
}
