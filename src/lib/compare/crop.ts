import { distanceAtTime, timeAtDistance } from "@/lib/analysis/interpolate";
import type { DistanceRange } from "@/lib/analysis/selection";
import { croppedTrack } from "@/lib/cropRace";
import { haversineM } from "@/lib/geo";
import type { TrackPoint } from "@/lib/track";
import { isSameCourseBothWays, projectOntoCourse, SAME_START_M } from "./projectOntoCourse";

/** One of the two races being compared. */
export type CropSide = "reference" | "comparison";

/** The stretch each race was cropped to, in its own `distanceM`; null leaves that race whole. */
export type CropPlan = Record<CropSide, DistanceRange | null>;

/** The same road run the same way, as a stretch of each race. */
export type SharedStretch = Record<CropSide, DistanceRange>;

/** Two races that share part of their route: how to crop them to it, and the shared stretch itself for comparing them whole. */
export type SharedRoute = CropPlan & { shared: SharedStretch };

/** How often along the comparison a shared stretch is looked for; the crop's start is found to about this. */
const CANDIDATE_SPACING_M = 100;
/** Within this of the other race's route counts as on it, as when lining two races up. */
const ON_ROUTE_M = 30;
/** Following the comparison stops after this far off the reference's route; further on is a new stretch. */
const MAX_UNMATCHED_M = 500;
/**
 * Two stretches that carry on from one another are one, across a side trip either race made, such as
 * a detour to water or a spur the other skipped, or a patch of lost GPS, up to this long.
 */
const MAX_SIDE_TRIP_M = 2000;
/** Too little shared to be worth comparing: under this share of the shorter race. */
const MIN_SHARED_SHARE = 0.5;
/** Trimming less than this off either end leaves a race whole; watches start and stop a little apart. */
const MIN_TRIM_M = SAME_START_M;
/** Reference samples kept for finding where it passes a point; plenty finer than the on-route distance. */
const PASS_SEARCH_SPACING_M = 10;

/**
 * How to crop two races that share only part of their route so they cover the same road: one run
 * along part of the other (a half on a marathon's second half, a 10k through its middle), or two that
 * set off from different places and join up, like two rim-to-rim runs down different trails.
 * Crops one race or both; null when they share too little of the route to compare.
 */
export function cropToSharedStretch(reference: TrackPoint[], comparison: TrackPoint[]): SharedRoute | null {
  const shorterM = Math.min(trackSpanM(reference), trackSpanM(comparison));
  for (const stretch of sharedStretches(reference, comparison)) {
    if (spanM(stretch.comparison) < MIN_SHARED_SHARE * shorterM) break;
    const plan = { reference: trimOrNull(reference, stretch.reference), comparison: trimOrNull(comparison, stretch.comparison) };
    if (!plan.reference && !plan.comparison) continue;
    const croppedReference = plan.reference ? croppedTrack(reference, plan.reference) : reference;
    const croppedComparison = plan.comparison ? croppedTrack(comparison, plan.comparison) : comparison;
    if (isSameCourseBothWays(croppedReference, croppedComparison)) return { ...plan, shared: stretch };
  }
  return null;
}

/**
 * Every stretch the two races ran together the same way, longest first. Walks the comparison and, at each
 * point not already inside a stretch, follows the reference forward from every time it passed there,
 * so an out-and-back or a lapped course still finds the pass going the same way.
 */
export function sharedStretches(reference: TrackPoint[], comparison: TrackPoint[]): SharedStretch[] {
  const searchIndices = locatedEvery(reference, PASS_SEARCH_SPACING_M);
  const stretches: SharedStretch[] = [];
  let coveredToM = -Infinity;
  let lastCandidateM = -Infinity;
  for (let index = 0; index < comparison.length; index++) {
    const point = comparison[index];
    if (!hasPosition(point) || point.distanceM <= coveredToM || point.distanceM < lastCandidateM + CANDIDATE_SPACING_M) continue;
    lastCandidateM = point.distanceM;
    for (const referenceIndex of passesNear(reference, searchIndices, point)) {
      const stretch = sharedFrom(reference, referenceIndex, comparison, index);
      if (!stretch) continue;
      stretches.push(stretch);
      coveredToM = Math.max(coveredToM, stretch.comparison.endDistanceM);
    }
  }
  return joinSideTrips(stretches).sort((a, b) => spanM(b.comparison) - spanM(a.comparison));
}

/** Joins stretches where one picks up shortly after another leaves off, in both races. */
function joinSideTrips(stretches: SharedStretch[]): SharedStretch[] {
  const joined: SharedStretch[] = [];
  for (const stretch of stretches.toSorted((a, b) => a.comparison.startDistanceM - b.comparison.startDistanceM)) {
    const carriesOn = (earlier: SharedStretch) =>
      (["reference", "comparison"] as const).every((side) => {
        const gapM = stretch[side].startDistanceM - earlier[side].endDistanceM;
        return gapM >= -ON_ROUTE_M && gapM <= MAX_SIDE_TRIP_M;
      });
    // Short scraps where the routes cross can sit between the two halves, so any earlier stretch may be the one.
    const index = joined.findIndex(carriesOn);
    if (index < 0) {
      joined.push(stretch);
      continue;
    }
    const earlier = joined[index];
    joined[index] = {
      reference: { ...earlier.reference, endDistanceM: Math.max(earlier.reference.endDistanceM, stretch.reference.endDistanceM) },
      comparison: { ...earlier.comparison, endDistanceM: Math.max(earlier.comparison.endDistanceM, stretch.comparison.endDistanceM) },
    };
  }
  return joined;
}

/** How far the two run together from these two samples, until the comparison leaves the reference's route for good. */
function sharedFrom(reference: TrackPoint[], referenceIndex: number, comparison: TrackPoint[], comparisonIndex: number): SharedStretch | null {
  const referenceTail = reference.slice(referenceIndex);
  const comparisonTail = comparison.slice(comparisonIndex);
  const positionsM = projectOntoCourse(referenceTail, comparisonTail, ON_ROUTE_M, MAX_UNMATCHED_M);
  if (positionsM[0] == null) return null;
  let lastMatch = 0;
  for (let index = 1; index < positionsM.length; index++) {
    if (positionsM[index] == null) continue;
    if (comparisonTail[index].distanceM - comparisonTail[lastMatch].distanceM > MAX_UNMATCHED_M) break;
    lastMatch = index;
  }
  if (lastMatch === 0) return null;
  return {
    reference: { startDistanceM: referenceTail[0].distanceM, endDistanceM: positionsM[lastMatch]! },
    comparison: { startDistanceM: comparisonTail[0].distanceM, endDistanceM: comparisonTail[lastMatch].distanceM },
  };
}

/** For each time the track passes within the on-route distance of `point`, the index of its closest sample. */
function passesNear(track: TrackPoint[], searchIndices: number[], point: TrackPoint & { lat: number; lon: number }): number[] {
  const closest: number[] = [];
  let passIndex = -1;
  let passGapM = Infinity;
  for (let search = 0; search <= searchIndices.length; search++) {
    const index = searchIndices[search];
    const sample = track[index];
    const gapM = sample && hasPosition(sample) ? haversineM(sample, point) : Infinity;
    if (gapM <= ON_ROUTE_M) {
      if (gapM < passGapM) [passIndex, passGapM] = [index, gapM];
    } else if (passIndex >= 0) {
      closest.push(passIndex);
      [passIndex, passGapM] = [-1, Infinity];
    }
  }
  return closest;
}

/** Indices of samples with GPS, at least `stepM` apart along the track. */
function locatedEvery(track: TrackPoint[], stepM: number): number[] {
  const indices: number[] = [];
  let lastM = -Infinity;
  track.forEach((point, index) => {
    if (hasPosition(point) && point.distanceM - lastM >= stepM) {
      indices.push(index);
      lastM = point.distanceM;
    }
  });
  return indices;
}

/**
 * A stretch of `from` as the same stretch of `to`, another version of the same recording that was trimmed, scaled
 * or snapped onto a course. Matched by clock time, which none of those change.
 */
export function rangeByTime(from: TrackPoint[], range: DistanceRange, to: TrackPoint[]): DistanceRange {
  return {
    startDistanceM: distanceAtTime(to, timeAtDistance(from, range.startDistanceM)),
    endDistanceM: distanceAtTime(to, timeAtDistance(from, range.endDistanceM)),
  };
}

/** The range to crop to, or null when it would trim next to nothing off either end. */
function trimOrNull(track: TrackPoint[], range: DistanceRange): DistanceRange | null {
  const trimsStart = range.startDistanceM - track[0].distanceM >= MIN_TRIM_M;
  const trimsEnd = track[track.length - 1].distanceM - range.endDistanceM >= MIN_TRIM_M;
  return trimsStart || trimsEnd ? range : null;
}

const spanM = (range: DistanceRange) => range.endDistanceM - range.startDistanceM;
const trackSpanM = (track: TrackPoint[]) => track[track.length - 1].distanceM - track[0].distanceM;

function hasPosition(point: TrackPoint): point is TrackPoint & { lat: number; lon: number } {
  return point.lat != null && point.lon != null;
}
