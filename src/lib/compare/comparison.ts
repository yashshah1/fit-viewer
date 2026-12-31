import { distanceAtTime, pathBetween, timeAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import type { DistanceRange } from "@/lib/analysis/selection";
import { chartSamples, type ChartSample } from "@/lib/chart/chartSamples";
import { croppedTrack } from "@/lib/cropRace";
import type { TrackPoint } from "@/lib/track";
import type { SharedStretch } from "./crop";
import { alignToCourse, courseDelta, type CourseDeltaPoint } from "./courseDelta";
import { courseGrid, isSameCourse } from "./projectOntoCourse";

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
  /** What the other race's own clock read at its start, or where the routes met when only a shared stretch is compared. */
  otherStartSec: number;
  /** Replaces the chart's default explanation of how the two were lined up. */
  note?: string;
  /** Where on the reference axis the two races shared the route, when only that stretch is compared. */
  sharedRange?: DistanceRange;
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
    otherStartSec: other[0].elapsedSec,
  };
}

/**
 * Compares two races whole over just the stretch of route they shared. The other race is placed on the
 * reference's axis by GPS over that stretch alone, and both are timed from where it begins, so the gap
 * starts at zero there. Off the stretch the other race has no data on the reference axis, but `track`
 * keeps all of it for the map. `shared` gives the stretch in each track's own `distanceM`.
 */
export function buildSharedStretchComparison(
  reference: TrackPoint[],
  other: TrackPoint[],
  shared: SharedStretch,
  names: ComparisonNames,
): Comparison {
  const referenceStretch = croppedTrack(reference, shared.reference);
  const otherStretch = croppedTrack(other, shared.comparison);
  const referenceFirst = reference.find((point) => point.distanceM >= shared.reference.startDistanceM) ?? reference[0];
  const otherFirst = other.find((point) => point.distanceM >= shared.comparison.startDistanceM) ?? other[0];
  const referenceStart = { distanceM: referenceFirst.distanceM, elapsedSec: referenceFirst.elapsedSec };
  const base = { ...names, alignment: "course" as const, isSameCourse: true, track: other, referenceStart, otherStartSec: otherFirst.elapsedSec };
  if (referenceStretch.length < 2 || otherStretch.length < 2) return { ...base, aligned: [], delta: [], samples: [] };

  // croppedTrack counts both from zero; shift back onto the reference's axis and the other race's own clock.
  const stretch = buildComparison(referenceStretch, otherStretch, names, "course");
  const aligned = stretch.aligned.map((point) => ({
    ...point,
    distanceM: point.distanceM + referenceFirst.distanceM,
    elapsedSec: point.elapsedSec + otherFirst.elapsedSec,
  }));
  return {
    ...base,
    aligned,
    delta: onReferenceGrid(
      reference,
      stretch.delta.map((point) => ({ ...point, positionM: point.positionM + referenceFirst.distanceM })),
    ),
    samples: aligned.length >= 2 ? chartSamples(aligned) : [],
    sharedRange: {
      startDistanceM: referenceFirst.distanceM,
      endDistanceM: referenceFirst.distanceM + referenceStretch[referenceStretch.length - 1].distanceM,
    },
  };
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

/** How much slower the other race ran the reference's second half than its first; negative for a negative split. */
export function comparisonHalvesDiffSec(comparison: Comparison, first: DistanceRange, second: DistanceRange): number | null {
  const firstSec = comparisonTimeForSpan(comparison, first.startDistanceM, first.endDistanceM);
  const secondSec = comparisonTimeForSpan(comparison, second.startDistanceM, second.endDistanceM);
  return firstSec == null || secondSec == null ? null : secondSec - firstSec;
}

/**
 * How many seconds the reference race was ahead on reaching `distanceM`, given its own clock time
 * there; negative when behind, null where the other race has no data or before a shared stretch begins.
 */
export function aheadAt(comparison: Comparison, distanceM: number, referenceElapsedSec: number): number | null {
  const { referenceStart } = comparison;
  if (distanceM < referenceStart.distanceM) return null;
  const otherSec = comparisonTimeForSpan(comparison, referenceStart.distanceM, distanceM);
  return otherSec == null ? null : otherSec - (referenceElapsedSec - referenceStart.elapsedSec);
}

/**
 * A delta measured from partway along the reference, moved onto the reference's own grid, where the chart reads
 * it. Each grid point is interpolated between the two delta points around it, and left out across a hole.
 */
function onReferenceGrid(reference: TrackPoint[], delta: CourseDeltaPoint[]): CourseDeltaPoint[] {
  if (delta.length < 2) return delta;
  const points: CourseDeltaPoint[] = [];
  let index = 1;
  for (const positionM of courseGrid(reference, DELTA_STEP_M)) {
    if (positionM < delta[0].positionM || positionM > delta[delta.length - 1].positionM) continue;
    while (delta[index].positionM < positionM) index++;
    const [before, after] = [delta[index - 1], delta[index]];
    if (after.positionM - before.positionM > DELTA_STEP_M * 1.5) continue;
    const fraction = after.positionM === before.positionM ? 0 : (positionM - before.positionM) / (after.positionM - before.positionM);
    points.push({ positionM, deltaSec: before.deltaSec + fraction * (after.deltaSec - before.deltaSec) });
  }
  // Keep the gap where the stretch ends, which the finish row and the totals read.
  const last = delta[delta.length - 1];
  if (points.at(-1)?.positionM !== last.positionM) points.push(last);
  return points;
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

/**
 * The other race's distances scaled so its start and finish land on the reference's. Interpolating between the
 * two ends puts the finish exactly on the reference's, where multiplying by a scale could round it a hair short
 * and leave a row ending at the finish untimed.
 */
function alignByStretching(reference: TrackPoint[], other: TrackPoint[]): TrackPoint[] {
  const referenceStartM = reference[0].distanceM;
  const referenceFinishM = reference[reference.length - 1].distanceM;
  const otherStartM = other[0].distanceM;
  const otherLengthM = lengthM(other);
  return other.map((point) => {
    const share = (point.distanceM - otherStartM) / otherLengthM;
    return { ...point, distanceM: referenceStartM * (1 - share) + referenceFinishM * share };
  });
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
