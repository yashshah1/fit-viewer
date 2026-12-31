import type { ReactNode } from "react";
import type { Segment } from "@/lib/analysis/segment";
import { classMerge } from "@/lib/classMerge";
import type { EntrantComparison } from "@/lib/compare/entrant";
import { gapSec, gapTintPercent, type GapBy } from "@/lib/compare/gaps";
import type { StopTimes } from "@/lib/compare/matchStops";
import { REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { formatDuration, formatGap } from "@/lib/format";

/** One header per compared race, which focuses it like its chip does. */
export function GapHeaders({
  comparisons,
  focusedId,
  onFocus,
}: {
  comparisons: EntrantComparison[];
  focusedId: string | null;
  onFocus: (id: string) => void;
}) {
  return comparisons.map(({ id, label, name, colorVar }) => (
    <th key={id} className="whitespace-nowrap py-2 pl-3 text-right font-medium normal-case">
      <button
        type="button"
        title={name}
        aria-pressed={id === focusedId}
        onClick={() => onFocus(id)}
        className={classMerge("inline-flex max-w-28 items-baseline gap-1.5 hover:text-zinc-900 dark:hover:text-zinc-100", id === focusedId && "text-zinc-900 dark:text-zinc-100")}
      >
        <span className="inline-block h-0.5 w-3 shrink-0 self-center" style={{ background: `var(${colorVar})` }} />
        <span className="truncate">{label}</span>
      </button>
    </th>
  ));
}

type CellsProps = {
  segment: Segment;
  comparisons: EntrantComparison[];
  gapBy: GapBy;
  /** The biggest gap among the rows on screen, which gets the deepest tint. */
  biggestSec: number;
};

/** How far behind (+) or ahead (−) of the open race each other race was, tinted with the colour of whichever was faster. */
export function GapCells({ segment, comparisons, gapBy, biggestSec }: CellsProps) {
  return comparisons.map((comparison) => {
    const sec = gapSec(comparison, segment, gapBy);
    if (sec == null) return <NoDataCell key={comparison.id} />;
    return (
      <TintedCell key={comparison.id} comparison={comparison} gapSec={sec} biggestSec={biggestSec} title={gapTitle(comparison, segment, gapBy, sec)}>
        {formatGap(sec)}
      </TintedCell>
    );
  });
}

const NoDataCell = () => <td className="py-2 pl-3 pr-1.5 text-right text-zinc-400" />;

type TintedCellProps = { comparison: EntrantComparison; gapSec: number; biggestSec: number; title: string; children: ReactNode };

function TintedCell({ comparison, gapSec: sec, biggestSec, title, children }: TintedCellProps) {
  const fasterColorVar = sec > 0 ? REFERENCE_COLOR_VAR : comparison.colorVar;
  return (
    <td
      title={title}
      className="whitespace-nowrap border-l-2 border-[var(--background)] py-2 pl-3 pr-1.5 text-right"
      style={{ background: `color-mix(in oklab, var(${fasterColorVar}) ${gapTintPercent(sec, biggestSec)}%, transparent)` }}
    >
      {children}
    </td>
  );
}

/** One place at least one race stopped at. */
type StopRow = { segment: Segment; times: StopTimes };

/** A race that ran straight past where others stopped saved all of their time there; null where it didn't run at all. */
function stopGapSec({ segment, times }: StopRow, { id, aligned }: EntrantComparison): number | null {
  const ranHere = aligned.length > 0 && segment.startDistanceM >= aligned[0].distanceM && segment.startDistanceM <= aligned[aligned.length - 1].distanceM;
  return ranHere ? (times.otherSecById.get(id) ?? 0) - (times.referenceSec ?? 0) : null;
}

/** How long each race stopped here, tinted like a gap. The times themselves, since not stopping at all is the point of many rows. */
export function StopCells({ segment, times, comparisons, biggestSec }: StopRow & { comparisons: EntrantComparison[]; biggestSec: number }) {
  return comparisons.map((comparison) => {
    const sec = stopGapSec({ segment, times }, comparison);
    if (sec == null) return <NoDataCell key={comparison.id} />;
    const stoppedSec = times.otherSecById.get(comparison.id);
    const title = stoppedSec == null ? `${comparison.label} didn't stop here` : `${comparison.label} stopped for ${formatDuration(stoppedSec)}`;
    return (
      <TintedCell key={comparison.id} comparison={comparison} gapSec={sec} biggestSec={biggestSec} title={title}>
        {stoppedSec == null ? "–" : formatDuration(stoppedSec)}
      </TintedCell>
    );
  });
}

export function biggestStopGapSec(segments: Segment[], timesById: Map<string, StopTimes>, comparisons: EntrantComparison[]): number {
  const gapsSec = segments.flatMap((segment) => {
    const times = timesById.get(segment.id);
    return times ? comparisons.map((comparison) => Math.abs(stopGapSec({ segment, times }, comparison) ?? 0)) : [];
  });
  return Math.max(0, ...gapsSec);
}

/** The biggest gap among these rows, so each table uses the whole range of tints. */
export function biggestGapSec(segments: Segment[], comparisons: EntrantComparison[], gapBy: GapBy): number {
  return Math.max(0, ...segments.flatMap((segment) => comparisons.map((comparison) => Math.abs(gapSec(comparison, segment, gapBy) ?? 0))));
}

function gapTitle({ label, referenceLabel }: EntrantComparison, segment: Segment, gapBy: GapBy, sec: number): string {
  if (gapBy === "running") {
    const [ahead, behind] = sec > 0 ? [referenceLabel, label] : [label, referenceLabel];
    return Math.round(sec) === 0 ? `Level at the end of ${segment.label}` : `${ahead} ahead of ${behind} by ${formatDuration(sec)} at the end of ${segment.label}`;
  }
  return `${label} took ${formatDuration(segment.durationSec + sec)}, ${referenceLabel} ${formatDuration(segment.durationSec)}`;
}
