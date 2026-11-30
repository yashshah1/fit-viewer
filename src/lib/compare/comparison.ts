import { distanceAtTime, pathBetween, timeAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import { chartSamples, type ChartSample } from "@/lib/chart/chartSamples";
import type { TrackPoint } from "@/lib/track";
import { alignToCourse, courseDelta, type CourseDeltaPoint } from "./courseDelta";
import { courseMismatch, isSameCourse } from "./projectOntoCourse";

const DELTA_STEP_M = 50;

/** How the other race was lined up against the reference. */
export type Alignment = "course" | "distance";

/** `label` and `referenceLabel` are the short names (usually years) the table and chart show. */
export type ComparisonNames = { name: string; label: string; referenceLabel: string };

export type Comparison = ComparisonNames & {
  alignment: Alignment;
  /** The other race with `distanceM` on the reference's distance axis; points off the reference route are left out. */
  aligned: TrackPoint[];
  /** The other race on its own distance axis, for drawing the route it ran: as recorded, or snapped onto a course. */
  track: TrackPoint[];
  /** Positive where the other race was behind the reference. */
  delta: CourseDeltaPoint[];
  samples: ChartSample[];
  /** Where the reference race's own clock and distance start, for running gaps measured from the gun. */
  referenceStart: { distanceM: number; elapsedSec: number };
  /** Replaces the chart's default explanation of how the two were lined up. */
  note?: string;
};

/**
 * Lines a second race up against the reference. Same-course races are matched by GPS position,
 * which removes the watches' different distance errors; anything else falls back to watch distance.
 */
/** `alignment` can be forced when the caller knows better, e.g. a ghost that shares the course exactly. */
export function buildComparison(
  reference: TrackPoint[],
  other: TrackPoint[],
  names: ComparisonNames,
  forcedAlignment?: Alignment,
): Comparison {
  const alignment: Alignment = forcedAlignment ?? (isSameCourse(reference, other) ? "course" : "distance");
  const aligned = alignment === "course" ? alignToCourse(reference, other) : alignByDistance(reference, other);
  const delta = alignment === "course" ? courseDelta(reference, other, DELTA_STEP_M) : distanceDelta(reference, aligned);
  const { distanceM, elapsedSec } = reference[0];
  return {
    ...names,
    alignment,
    aligned,
    track: other,
    delta,
    samples: aligned.length >= 2 ? chartSamples(aligned) : [],
    referenceStart: { distanceM, elapsedSec },
  };
}

/**
 * Why two races can't be compared, or null when they ran the same course. Checked both ways, so a
 * run that covers only part of the other's route (a DNF, or a 10k on a half's course) is refused too.
 */
export function differentCourseMessage(reference: TrackPoint[], other: TrackPoint[], otherName: string): string | null {
  const mismatch = courseMismatch(reference, other) ?? courseMismatch(other, reference);
  if (!mismatch) return null;
  if (mismatch.reason === "no-gps") {
    return `Can't compare with ${otherName}: one of the two has no GPS track, so there's no way to check it's the same course.`;
  }
  if (mismatch.reason === "different-start") {
    return `${otherName} isn't the same race: it starts ${(mismatch.startGapM / 1000).toFixed(1)} km from this race's start.`;
  }
  return `${otherName} isn't the same race: only ${Math.round(mismatch.onRouteShare * 100)}% of the route overlaps.`;
}

/**
 * The other race's own path over a stretch of the reference course, found by when it reached each end.
 * Following its own track keeps detours and reroutes, which the reference axis skips over.
 */
export function comparisonPathBetween(comparison: Comparison, startDistanceM: number, endDistanceM: number): LatLon[] {
  const { aligned, track } = comparison;
  if (aligned.length < 2) return [];
  const clamp = (distanceM: number) => Math.min(aligned[aligned.length - 1].distanceM, Math.max(aligned[0].distanceM, distanceM));
  const ownDistanceAt = (distanceM: number) => distanceAtTime(track, timeAtDistance(aligned, clamp(distanceM)));
  return pathBetween(track, ownDistanceAt(startDistanceM), ownDistanceAt(endDistanceM));
}

/** The other race's time over a stretch of the reference axis, or null where it has no data. */
export function comparisonTimeForSpan(comparison: Comparison, startDistanceM: number, endDistanceM: number): number | null {
  const { aligned } = comparison;
  if (aligned.length < 2 || startDistanceM < aligned[0].distanceM || endDistanceM > aligned[aligned.length - 1].distanceM) {
    return null;
  }
  return timeAtDistance(aligned, endDistanceM) - timeAtDistance(aligned, startDistanceM);
}

/**
 * How many seconds the reference race was ahead on reaching `distanceM`, given its own clock time
 * there; negative when behind, null where the other race has no data.
 */
export function aheadAt(comparison: Comparison, distanceM: number, referenceElapsedSec: number): number | null {
  const { referenceStart } = comparison;
  const otherSec = comparisonTimeForSpan(comparison, referenceStart.distanceM, distanceM);
  return otherSec == null ? null : otherSec - (referenceElapsedSec - referenceStart.elapsedSec);
}

function alignByDistance(reference: TrackPoint[], other: TrackPoint[]): TrackPoint[] {
  const offsetM = reference[0].distanceM - other[0].distanceM;
  return other.map((point) => ({ ...point, distanceM: point.distanceM + offsetM }));
}

function distanceDelta(reference: TrackPoint[], aligned: TrackPoint[]): CourseDeltaPoint[] {
  const startM = reference[0].distanceM;
  const endM = Math.min(reference[reference.length - 1].distanceM, aligned[aligned.length - 1].distanceM);
  const points: CourseDeltaPoint[] = [];
  for (let positionM = startM; positionM <= endM; positionM += DELTA_STEP_M) {
    const otherSec = timeAtDistance(aligned, positionM) - aligned[0].elapsedSec;
    const referenceSec = timeAtDistance(reference, positionM) - reference[0].elapsedSec;
    points.push({ positionM, deltaSec: otherSec - referenceSec });
  }
  return points;
}
