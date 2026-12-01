import { distanceAtTime, pathBetween, timeAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import type { DistanceRange } from "@/lib/analysis/selection";
import { chartSamples, type ChartSample } from "@/lib/chart/chartSamples";
import type { TrackPoint } from "@/lib/track";
import { alignToCourse, courseDelta, type CourseDeltaPoint } from "./courseDelta";
import { courseMismatch, isSameCourse } from "./projectOntoCourse";

const DELTA_STEP_M = 50;
/** Races on different courses within this share of each other's length are taken to be the same distance. */
const STRETCH_TOLERANCE = 0.1;

/**
 * How the other race was lined up against the reference: by GPS position on the same course, by watch
 * distance stretched so both finishes meet, or by raw watch distance when the two are different lengths.
 */
export type Alignment = "course" | "stretched" | "distance";

const ALIGNMENT_NOTES: Record<Alignment, string> = {
  course: "Same course: lined up by GPS position",
  stretched: "Different courses: distances stretched so both finishes line up",
  distance: "Different courses: lined up by watch distance",
};

/** The chart's explanation of how the two races were lined up, when the comparison has no `note` of its own. */
export function alignmentNote(alignment: Alignment): string {
  return ALIGNMENT_NOTES[alignment];
}

/** `label` and `referenceLabel` are the short names (usually years) the table and chart show. */
export type ComparisonNames = { name: string; label: string; referenceLabel: string };

export type Comparison = ComparisonNames & {
  alignment: Alignment;
  /** Both races ran the same route, so the map draws them together; otherwise each gets a map of its own. */
  isSameCourse: boolean;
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
 * which removes the watches' different distance errors. Different courses of about the same length
 * are stretched to finish together, so the gap at the finish is the gap in finish times; anything
 * else falls back to watch distance.
 */
/**
 * `alignment` can be forced when the caller knows both ran the same course, e.g. a ghost that shares it
 * exactly, or two races already measured along a library course.
 */
export function buildComparison(
  reference: TrackPoint[],
  other: TrackPoint[],
  names: ComparisonNames,
  forcedAlignment?: Alignment,
): Comparison {
  const isSameRoute = forcedAlignment != null || isSameCourse(reference, other);
  const alignment = forcedAlignment ?? (isSameRoute ? "course" : alignmentAcrossCourses(reference, other));
  const aligned = ALIGNERS[alignment](reference, other);
  const delta = alignment === "course" ? courseDelta(reference, other, DELTA_STEP_M) : distanceDelta(reference, aligned);
  const { distanceM, elapsedSec } = reference[0];
  return {
    ...names,
    alignment,
    isSameCourse: isSameRoute,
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
  const range = comparisonRangeOnTrack(comparison, { startDistanceM, endDistanceM });
  return range ? pathBetween(comparison.track, range.startDistanceM, range.endDistanceM) : [];
}

/** A stretch of the reference axis on the other race's own track, cut to where the other race has data. */
export function comparisonRangeOnTrack(comparison: Comparison, range: DistanceRange): DistanceRange | null {
  const { aligned } = comparison;
  if (aligned.length < 2) return null;
  const clamp = (distanceM: number) => Math.min(aligned[aligned.length - 1].distanceM, Math.max(aligned[0].distanceM, distanceM));
  return {
    startDistanceM: comparisonDistanceAt(comparison, clamp(range.startDistanceM))!,
    endDistanceM: comparisonDistanceAt(comparison, clamp(range.endDistanceM))!,
  };
}

/**
 * Where on its own track the other race was when it reached `distanceM` on the reference axis, found by
 * the time it got there; null where it has no data.
 */
export function comparisonDistanceAt(comparison: Comparison, distanceM: number): number | null {
  const { aligned, track } = comparison;
  if (aligned.length < 2 || distanceM < aligned[0].distanceM || distanceM > aligned[aligned.length - 1].distanceM) return null;
  return distanceAtTime(track, timeAtDistance(aligned, distanceM));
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

function alignmentAcrossCourses(reference: TrackPoint[], other: TrackPoint[]): Alignment {
  return Math.abs(lengthM(other) / lengthM(reference) - 1) <= STRETCH_TOLERANCE ? "stretched" : "distance";
}

const ALIGNERS: Record<Alignment, (reference: TrackPoint[], other: TrackPoint[]) => TrackPoint[]> = {
  course: alignToCourse,
  stretched: alignByStretching,
  distance: alignByDistance,
};

const lengthM = (track: TrackPoint[]) => track[track.length - 1].distanceM - track[0].distanceM;

/** The other race's distances scaled so its start and finish land on the reference's. */
function alignByStretching(reference: TrackPoint[], other: TrackPoint[]): TrackPoint[] {
  const scale = lengthM(reference) / lengthM(other);
  const referenceStartM = reference[0].distanceM;
  const otherStartM = other[0].distanceM;
  return other.map((point) => ({ ...point, distanceM: referenceStartM + (point.distanceM - otherStartM) * scale }));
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
