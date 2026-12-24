"use client";

import type { ReactNode } from "react";
import { formatDuration } from "@/lib/format";
import { FileInputLabel } from "./FileInputLabel";
import { RaceMarker } from "./RaceMarker";

/** Each race's time under its short label, usually its year; `scope` says over what, "overall" or a shared stretch. */
export type ComparisonTotals = { referenceLabel: string; referenceSec: number; label: string; otherSec: number; scope: string };

type Props = {
  totals: ComparisonTotals | null;
  onFile: (file: File) => void;
  /** Absent while Strava isn't connected. */
  onCompareStrava?: () => void;
  onStartGhost: () => void;
  onRemove: () => void;
  /** The compared race is played backwards, after the user confirmed it ran this course the other way round. */
  isReversed: boolean;
  /** Which races were cropped to the stretch both ran, after the user agreed to it. */
  cropped: { reference: boolean; comparison: boolean };
  /** Each race's weather beside its time; null for a ghost, which has no weather of its own. */
  weather: { reference: ReactNode; other: ReactNode } | null;
  /** Each race's course and what can be done about it; null for a ghost, which runs this race's course. */
  courses: { reference: ReactNode; other: ReactNode } | null;
  /** Switches how the races are compared: at the same place or time, and over what when they share only part of a route. */
  modeControl?: ReactNode;
};

const STRAVA_LABEL = "Compare with a Strava activity";
const GHOST_LABEL = "Race a ghost";

/** Outlined so they read as buttons; on narrow screens they share the row and shorten with an ellipsis, the title giving the full text. */
const ACTION_BUTTON =
  "min-w-0 max-w-full flex-1 truncate rounded-md border border-zinc-400 px-3 py-1.5 text-center font-medium text-zinc-800 hover:bg-zinc-100 sm:flex-none dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800";

export function ComparisonPicker({ totals, onFile, onCompareStrava, onStartGhost, onRemove, isReversed, cropped, weather, courses, modeControl }: Props) {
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
  const races = [
    {
      race: { label: totals.referenceLabel, colorVar: "--chart-series" },
      seconds: totals.referenceSec,
      badges: cropped.reference && <CroppedBadge />,
      course: courses?.reference,
      weather: weather?.reference,
    },
    {
      race: { label: totals.label, colorVar: "--chart-series-2" },
      seconds: totals.otherSec,
      badges: (
        <>
          {cropped.comparison && <CroppedBadge />}
          {isReversed && <ReversedBadge />}
        </>
      ),
      course: courses?.other,
      weather: weather?.other,
    },
  ];
  return (
    <div className="flex flex-col gap-2 text-sm">
      {/* Wide enough, each race is a row of the same columns so times, courses and weather line up; narrower, each row wraps. */}
      <div className="flex flex-col gap-2 lg:grid lg:grid-cols-[auto_auto_auto_1fr] lg:items-baseline lg:gap-x-8 lg:gap-y-1.5">
        {races.map(({ race, seconds, badges, course, weather: raceWeather }) => (
          <div key={race.colorVar} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 lg:contents">
            <span className="flex items-baseline gap-2">
              <RaceMarker race={race} />
              {badges}
            </span>
            <span className="font-semibold tabular-nums">{formatDuration(seconds)}</span>
            <span className="min-w-0">{course}</span>
            <span className="text-zinc-600 dark:text-zinc-400">{raceWeather}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 text-zinc-600 dark:text-zinc-400">
        <span>
          {marginSec < 1 ? (
            totals.scope === "overall" ? "Same finish time" : `Same time ${totals.scope}`
          ) : (
            <>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{fasterLabel}</span> was{" "}
              <span className="tabular-nums">{formatDuration(marginSec)}</span> faster {totals.scope}
            </>
          )}
        </span>
        {modeControl}
        <button type="button" onClick={onRemove} aria-label="Stop comparing" className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
          ✕
        </button>
      </div>
    </div>
  );
}

function ReversedBadge() {
  return (
    <span className="self-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">
      ⇄ Reversed
    </span>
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
