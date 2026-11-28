"use client";

import { formatDuration } from "@/lib/format";

type Props = {
  comparisonName: string | null;
  /** Gap at the last point both races share; positive means this race was ahead. */
  finalAheadSec: number | null;
  onFile: (file: File) => void;
  /** Absent while Strava isn't connected. */
  onCompareStrava?: () => void;
  onStartGhost: () => void;
  onRemove: () => void;
};

export function ComparisonPicker({ comparisonName, finalAheadSec, onFile, onCompareStrava, onStartGhost, onRemove }: Props) {
  if (!comparisonName) {
    return (
      <div className="flex flex-wrap gap-x-4 text-sm text-zinc-600 dark:text-zinc-400">
        {onCompareStrava && (
          <button type="button" onClick={onCompareStrava} className="underline underline-offset-2">
            Compare with a Strava activity…
          </button>
        )}
        <label className="cursor-pointer underline underline-offset-2">
          {onCompareStrava ? "Compare with a file…" : "Compare with another race…"}
          <input
            type="file"
            accept=".fit,.gpx"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
              event.target.value = "";
            }}
          />
        </label>
        <button type="button" onClick={onStartGhost} className="underline underline-offset-2">
          Race a ghost…
        </button>
      </div>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-block h-0.5 w-4 bg-[var(--chart-series-2)]" />
      <span>
        vs <span className="font-medium">{comparisonName}</span>
        {finalAheadSec != null && (
          <span className="tabular-nums text-zinc-600 dark:text-zinc-400">
            {" "}
            · finished {formatDuration(Math.abs(finalAheadSec))} {finalAheadSec >= 0 ? "ahead" : "behind"}
          </span>
        )}
      </span>
      <button type="button" onClick={onRemove} aria-label="Stop comparing" className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        ✕
      </button>
    </p>
  );
}
