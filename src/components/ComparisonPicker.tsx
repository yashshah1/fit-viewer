"use client";

import type { ReactNode } from "react";
import { formatDuration } from "@/lib/format";
import { FileInputLabel } from "./FileInputLabel";

/** Each race's finish time under its short label, usually its year. */
export type ComparisonTotals = { referenceLabel: string; referenceSec: number; label: string; otherSec: number };

type Props = {
  totals: ComparisonTotals | null;
  onFile: (file: File) => void;
  /** Absent while Strava isn't connected. */
  onCompareStrava?: () => void;
  onStartGhost: () => void;
  onRemove: () => void;
  /** Each race's weather beside its time; null for a ghost, which has no weather of its own. */
  weather: { reference: ReactNode; other: ReactNode } | null;
};

export function ComparisonPicker({ totals, onFile, onCompareStrava, onStartGhost, onRemove, weather }: Props) {
  if (!totals) {
    return (
      <div className="flex flex-wrap gap-x-4 text-sm text-zinc-600 dark:text-zinc-400">
        {onCompareStrava && (
          <button type="button" onClick={onCompareStrava} className="underline underline-offset-2">
            Compare with a Strava activity…
          </button>
        )}
        <FileInputLabel accept=".fit,.gpx" onFile={onFile} className="underline underline-offset-2">
          {onCompareStrava ? "Compare with a file…" : "Compare with another race…"}
        </FileInputLabel>
        <button type="button" onClick={onStartGhost} className="underline underline-offset-2">
          Race a ghost…
        </button>
      </div>
    );
  }
  const fasterLabel = totals.referenceSec <= totals.otherSec ? totals.referenceLabel : totals.label;
  const marginSec = Math.abs(totals.otherSec - totals.referenceSec);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
      <div className="flex items-baseline gap-3">
        <RaceTotal colorVar="--chart-series" label={totals.referenceLabel} seconds={totals.referenceSec} />
        {weather?.reference}
      </div>
      <div className="flex items-baseline gap-3">
        <RaceTotal colorVar="--chart-series-2" label={totals.label} seconds={totals.otherSec} />
        {weather?.other}
      </div>
      <span className="text-zinc-600 dark:text-zinc-400">
        {marginSec < 1 ? (
          "Same finish time"
        ) : (
          <>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">{fasterLabel}</span> was{" "}
            <span className="tabular-nums">{formatDuration(marginSec)}</span> faster overall
          </>
        )}
      </span>
      <button type="button" onClick={onRemove} aria-label="Stop comparing" className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        ✕
      </button>
    </div>
  );
}

function RaceTotal({ colorVar, label, seconds }: { colorVar: string; label: string; seconds: number }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="inline-block h-0.5 w-4 self-center" style={{ background: `var(${colorVar})` }} />
      <span className="font-medium">{label}</span>
      <span className="tabular-nums font-semibold">{formatDuration(seconds)}</span>
    </span>
  );
}
