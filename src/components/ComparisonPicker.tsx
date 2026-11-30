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
  /** The compared race is played backwards, after the user confirmed it ran this course the other way round. */
  isReversed: boolean;
  /** Which race was cropped to the stretch both ran, after the user agreed to it. */
  croppedSide: "reference" | "comparison" | null;
  /** Each race's weather beside its time; null for a ghost, which has no weather of its own. */
  weather: { reference: ReactNode; other: ReactNode } | null;
};

const STRAVA_LABEL = "Compare with a Strava activity";
const GHOST_LABEL = "Race a ghost";

/** Outlined so they read as buttons; on narrow screens they share the row and shorten with an ellipsis, the title giving the full text. */
const ACTION_BUTTON =
  "min-w-0 max-w-full flex-1 truncate rounded-md border border-zinc-400 px-3 py-1.5 text-center font-medium text-zinc-800 hover:bg-zinc-100 sm:flex-none dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800";

export function ComparisonPicker({ totals, onFile, onCompareStrava, onStartGhost, onRemove, isReversed, croppedSide, weather }: Props) {
  if (!totals) {
    const fileLabel = onCompareStrava ? "Compare with a file" : "Compare with another race";
    return (
      <div className="flex flex-wrap gap-2 text-sm">
        {onCompareStrava && (
          <button type="button" onClick={onCompareStrava} title={STRAVA_LABEL} className={ACTION_BUTTON}>
            {STRAVA_LABEL}
          </button>
        )}
        <FileInputLabel accept=".fit,.gpx" onFile={onFile} title={fileLabel} className={ACTION_BUTTON}>
          {fileLabel}
        </FileInputLabel>
        <button type="button" onClick={onStartGhost} title={GHOST_LABEL} className={ACTION_BUTTON}>
          {GHOST_LABEL}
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
        {croppedSide === "reference" && <CroppedBadge />}
        {weather?.reference}
      </div>
      <div className="flex items-baseline gap-3">
        <RaceTotal colorVar="--chart-series-2" label={totals.label} seconds={totals.otherSec} />
        {croppedSide === "comparison" && <CroppedBadge />}
        {isReversed && (
          <span className="self-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">
            ⇄ Reversed
          </span>
        )}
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

function CroppedBadge() {
  return (
    <span
      title="Cropped to the stretch both races ran; stop comparing to see the whole race"
      className="self-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100"
    >
      ✂ Cropped
    </span>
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
