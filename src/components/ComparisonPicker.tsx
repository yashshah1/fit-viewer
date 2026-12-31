"use client";

import type { ComponentProps, ReactNode } from "react";
import { OPEN_RACE_ID, type ComparisonTotals } from "@/lib/compare/entrant";
import { REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { formatDuration } from "@/lib/format";
import { AddRaceActions } from "./AddRaceActions";
import { RaceChips, type RaceChip } from "./RaceChips";
import { EditableRaceLabel } from "./EditableRaceLabel";
import { RaceMarker, type RaceMark } from "./RaceMarker";

type Props = {
  reference: ComponentProps<typeof RaceChips>["reference"];
  /** One per race or ghost being compared; empty when there's nothing yet. */
  chips: RaceChip[];
  /** The chip whose details are shown. */
  focused: RaceChip | null;
  onFocus: (id: string) => void;
  onRemove: (id: string) => void;
  onRename: (id: string, label: string) => void;
  onClear: () => void;
  /** Makes the focused race the open one, with this one compared to it; absent for a ghost. */
  onSwap?: () => void;
  /** No more races fit, so none can be added. */
  isFull: boolean;
  addActions: Omit<ComponentProps<typeof AddRaceActions>, "isCompact">;
  /** The focused race is played backwards, after the user confirmed it ran this course the other way round. */
  isReversed: boolean;
  /** Which races were cropped to the stretch both ran, after the user agreed to it. */
  cropped: { reference: boolean; comparison: boolean };
  /** Each race's weather; null while there's only a ghost, which has none of its own. */
  weather: { reference: ReactNode; other: ReactNode } | null;
  /** Each race's course and what can be done about it, or a ghost's pacing; null while there's only a ghost. */
  courses: { reference: ReactNode; other: ReactNode } | null;
  /** Switches how the races are compared: at the same place or time, and over what when they share only part of a route. */
  modeControl?: ReactNode;
};

/** A race's row or line: the open race's, or the focused one's. */
type RaceDetails = { id: string; race: RaceMark; seconds: number; badges: ReactNode; course: ReactNode; weather: ReactNode };

/** What the open race is compared with: how to add a race, then the races and how they're lined up. */
export function ComparisonPicker(props: Props) {
  const { reference, chips, focused, onFocus, onRemove, onRename, onClear, onSwap, isFull, addActions, isReversed, cropped, weather, courses, modeControl } = props;
  if (!focused || (chips.length === 1 && !focused.totals)) return <AddRaceActions {...addActions} isCompact={false} />;

  const details: RaceDetails[] = [
    {
      id: OPEN_RACE_ID,
      race: { label: reference.label, colorVar: REFERENCE_COLOR_VAR },
      seconds: focused.totals?.referenceSec ?? reference.seconds,
      badges: cropped.reference && <CroppedBadge />,
      course: courses?.reference,
      weather: weather?.reference,
    },
    {
      id: focused.id,
      race: { label: focused.label, colorVar: focused.colorVar },
      seconds: focused.totals?.otherSec ?? 0,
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
  // A ghost is called one, and a race beside only a ghost is "You".
  const labelOf = ({ id, race }: RaceDetails) =>
    courses && id !== "ghost" ? <EditableRaceLabel key={race.label} race={race} onRename={(label) => onRename(id, label)} /> : <RaceMarker race={race} />;
  const swap = onSwap && (
    <button
      type="button"
      onClick={onSwap}
      title={`Open ${focused.label} and measure every other race's gap from it`}
      className="underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100"
    >
      Measure from {focused.label}
    </button>
  );
  const addMore = isFull ? null : <AddRaceActions {...addActions} isCompact />;
  if (chips.length > 1) {
    return (
      <>
        <RaceChips reference={reference} chips={chips} focusedId={focused.id} onFocus={onFocus} onRemove={onRemove}>
          {addMore}
        </RaceChips>
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 text-sm text-zinc-600 dark:text-zinc-400">
          {courses &&
            details.map((shown) => (
              <span key={shown.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {labelOf(shown)}
                {shown.badges}
                {shown.course}
                {shown.weather}
              </span>
            ))}
          {modeControl}
          {swap}
          <StopComparing onClick={onClear} />
        </div>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-sm">
      {/* Wide enough, each race is a row of the same columns so times, courses and weather line up; narrower, each row wraps. */}
      <div className="flex flex-col gap-2 lg:grid lg:grid-cols-[auto_auto_auto_1fr] lg:items-baseline lg:gap-x-8 lg:gap-y-1.5">
        {details.map((shown) => (
          <div key={shown.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 lg:contents">
            <span className="flex items-baseline gap-2">
              {labelOf(shown)}
              {shown.badges}
            </span>
            <span className="font-semibold tabular-nums">{formatDuration(shown.seconds)}</span>
            <span className="min-w-0">{shown.course}</span>
            <span className="text-zinc-600 dark:text-zinc-400">{shown.weather}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 text-zinc-600 dark:text-zinc-400">
        {focused.totals && <FasterRace totals={focused.totals} />}
        {modeControl}
        {swap}
        <StopComparing onClick={onClear} />
        {addMore}
      </div>
    </div>
  );
}

function FasterRace({ totals }: { totals: ComparisonTotals }) {
  const { referenceSec, otherSec, scope } = totals;
  const marginSec = Math.abs(otherSec - referenceSec);
  if (marginSec < 1) return <span>{scope === "overall" ? "Same finish time" : `Same time ${scope}`}</span>;
  return (
    <span>
      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{referenceSec <= otherSec ? totals.referenceLabel : totals.label}</span> was{" "}
      <span className="tabular-nums">{formatDuration(marginSec)}</span> faster {scope}
    </span>
  );
}

function StopComparing({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Stop comparing" title="Stop comparing" className="text-muted hover:text-zinc-900 dark:hover:text-zinc-100">
      ✕
    </button>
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
