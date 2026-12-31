import { distanceAtTime, positionAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import type { RacePoint } from "@/lib/chart/chartAxis";
import { clockSamples, type ChartSample } from "@/lib/chart/chartSamples";
import type { TrackPoint } from "@/lib/track";
import { alignmentNote, comparisonDistanceAt, type Comparison } from "./comparison";
import { MAX_INTERPOLATED_GAP_M } from "./courseDelta";

/** Whether two races are compared where they passed the same place, or where each was at the same race time. */
export type CompareBy = "place" | "time";

/** Where the other race was at one moment of the reference's race clock. */
export type SameTimeGap = {
  elapsedSec: number;
  /** The other race's position on the reference's distance axis. */
  positionM: number;
  /** How far the reference was ahead; negative when behind. */
  aheadM: number;
};

/** A comparison read by race clock, at the times of the reference's own chart samples. */
export type SameTime = {
  /** Left out while the other race was off the reference's route. Once finished, it stays at the finish. */
  gaps: SameTimeGap[];
  /** The other race's readings on the reference's clock, until it finished. */
  samples: ChartSample[];
};

/** Reads the comparison at the times of `referenceSamples`, which must be evenly spaced in time. */
export function sameTimeComparison(comparison: Comparison, referenceSamples: ChartSample[]): SameTime {
  const { aligned } = comparison;
  if (aligned.length < 2) return { gaps: [], samples: [] };

  const holes = offRouteTimes(comparison);
  const isOffRoute = (otherSec: number) => holes.some((hole) => otherSec > hole.fromSec && otherSec < hole.toSec);
  const gaps = referenceSamples.flatMap(({ elapsedSec, distanceM }) => {
    const positionM = positionAtTime(comparison, elapsedSec);
    if (positionM == null || isOffRoute(otherSecAt(comparison, elapsedSec))) return [];
    return [{ elapsedSec, positionM, aheadM: distanceM - positionM }];
  });

  const onReferenceClock = aligned.map((point) => ({ ...point, elapsedSec: referenceSecAt(comparison, point.elapsedSec) }));
  const firstSec = onReferenceClock[0].elapsedSec;
  const lastSec = onReferenceClock[onReferenceClock.length - 1].elapsedSec;
  const timesSec = referenceSamples.map((sample) => sample.elapsedSec).filter((sec) => sec >= firstSec && sec <= lastSec);
  return { gaps, samples: clockSamples(onReferenceClock, timesSec) };
}

/**
 * When the last runner finished, on the reference's clock. Races of different lengths are left out, or an ultra
 * would squeeze the 10k it's compared with into the first few minutes of the chart. Over a shared stretch the other
 * race ends where the routes part.
 */
export function lastFinishSec(reference: TrackPoint[], comparisons: Comparison[]): number {
  const othersSec = comparisons
    .filter(({ alignment, aligned }) => alignment !== "distance" && aligned.length > 0)
    .map((comparison) => referenceSecAt(comparison, finishSec(comparison.sharedRange ? comparison.aligned : comparison.track)));
  return Math.max(finishSec(reference), ...othersSec);
}

/** Where on its own track the other race was at a moment of the reference's clock; at its start before it set off, and its finish after. */
export function comparisonDistanceAtTime(comparison: Comparison, referenceSec: number): number {
  return distanceAtTime(comparison.track, otherSecAt(comparison, referenceSec));
}

/**
 * Where on the map the other runner was at a moment of the reference race. Null when compared at the same place
 * on the same course, where both runners are at the one spot.
 */
export function comparisonCursorPosition(comparison: Comparison, cursor: RacePoint, compareBy: CompareBy): LatLon | null {
  if (compareBy === "place" && comparison.isSameCourse) return null;
  const distanceM =
    compareBy === "time" ? comparisonDistanceAtTime(comparison, cursor.elapsedSec) : comparisonDistanceAt(comparison, cursor.distanceM);
  return distanceM == null ? null : positionAtDistance(comparison.track, distanceM);
}

/** How far the other race got along the reference axis between two moments, or null where it has no data for all of it. */
export function comparisonDistanceDuring(comparison: Comparison, startSec: number, endSec: number): number | null {
  if (otherSecAt(comparison, endSec) > finishSec(comparison.track)) return null;
  const startM = positionAtTime(comparison, startSec);
  const endM = positionAtTime(comparison, endSec);
  return startM == null || endM == null ? null : endM - startM;
}

/** The chart's explanation of a same-time comparison: what the clocks count from, then how the distances were lined up. */
export function sameTimeNote(comparison: Comparison): string {
  if (comparison.sharedRange) return "Same time since the routes met, over the shared stretch";
  return `Same time since each start. ${comparison.note ?? alignmentNote(comparison.alignment)}`;
}

/** The other race's own clock at a moment of the reference's, both counted from where the comparison starts. */
export function otherSecAt({ referenceStart, otherStartSec }: Comparison, referenceSec: number): number {
  return otherStartSec + (referenceSec - referenceStart.elapsedSec);
}

/** The reference's clock when the other race's own read `otherSec`. */
export function referenceSecAt({ referenceStart, otherStartSec }: Comparison, otherSec: number): number {
  return referenceStart.elapsedSec + (otherSec - otherStartSec);
}

export const finishSec = (track: TrackPoint[]) => track[track.length - 1].elapsedSec;

/** The other race's position on the reference's axis at a moment of its clock, its finish once it's in; null before it reached this route. */
export function positionAtTime(comparison: Comparison, referenceSec: number): number | null {
  const { aligned, track } = comparison;
  if (aligned.length < 2) return null;
  const otherSec = Math.min(otherSecAt(comparison, referenceSec), finishSec(track));
  if (otherSec < aligned[0].elapsedSec || otherSec > finishSec(aligned)) return null;
  return distanceAtTime(aligned, otherSec);
}

/** When the other race was away from the reference's route, which leaves two aligned points far apart. */
function offRouteTimes({ alignment, aligned }: Comparison): { fromSec: number; toSec: number }[] {
  // Only GPS matching drops points; otherwise a wide step is just a sparse recording.
  if (alignment !== "course") return [];
  return aligned.flatMap((point, index) => {
    const previous = aligned[index - 1];
    return previous && point.distanceM - previous.distanceM > MAX_INTERPOLATED_GAP_M
      ? [{ fromSec: previous.elapsedSec, toSec: point.elapsedSec }]
      : [];
  });
}
