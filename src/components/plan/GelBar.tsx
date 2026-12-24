"use client";

import { useState } from "react";
import { gelDistances, longestGelGapSec, type Gel, type PlannedLeg } from "@/lib/plan/racePlan";
import { formatClock } from "./planText";

const GEL_INTERVALS_MIN = [30, 40, 45, 60];

type Props = {
  planned: PlannedLeg[];
  gels: Gel[];
  raceSec: number;
  onAddGels: (distancesM: number[]) => void;
  onRemoveAll: () => void;
};

/** Fills the race with gels in one go, then sums them up. */
export function GelBar({ planned, gels, raceSec, onAddGels, onRemoveAll }: Props) {
  const [intervalMin, setIntervalMin] = useState(45);

  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
      {gels.length === 0 ? (
        <>
          <span>Click the course to add a gel, or</span>
          <button
            type="button"
            onClick={() => onAddGels(gelDistances(planned, intervalMin * 60))}
            className="font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100"
          >
            add one every
          </button>
          <select
            value={intervalMin}
            aria-label="Minutes between gels"
            onChange={(event) => setIntervalMin(Number(event.target.value))}
            className="rounded-md border border-zinc-300 bg-transparent px-1 py-0.5 dark:border-zinc-700"
          >
            {GEL_INTERVALS_MIN.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </select>
        </>
      ) : (
        <>
          <span className="tabular-nums">
            {gels.length} {gels.length === 1 ? "gel" : "gels"}, longest gap {formatClock(longestGelGapSec(planned, gels), raceSec)}
          </span>
          <button type="button" onClick={onRemoveAll} className="underline underline-offset-2">
            Remove all
          </button>
        </>
      )}
      <button type="button" onClick={() => window.print()} className="ml-auto underline underline-offset-2">
        Print race sheet
      </button>
    </div>
  );
}
