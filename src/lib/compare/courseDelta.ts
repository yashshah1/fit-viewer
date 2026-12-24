import { timeAtDistance } from "@/lib/analysis/interpolate";
import type { TrackPoint } from "@/lib/track";
import { courseGrid, projectOntoCourse } from "./projectOntoCourse";

/**
 * Watches start and stop a few metres either side of the mats. Within this distance, a race's own
 * start and finish count as the course's, so the delta starts at zero and ends at the difference in totals.
 */
const START_FINISH_SNAP_M = 30;
/**
 * Off-route stretches shorter than this are usually a few noisy GPS fixes;
 * interpolating across them is more useful than a hole in the chart.
 */
export const MAX_INTERPOLATED_GAP_M = 100;

export type CourseDeltaPoint = {
  /** Position on the reference course, in the reference track's `distanceM`. */
  positionM: number;
  /** Seconds the other race was behind the reference here; negative when ahead. */
  deltaSec: number;
};

type CourseGap = { fromM: number; toM: number };

/**
 * `other`'s samples placed on the reference course: `distanceM` becomes the course position,
 * and samples off the route or without GPS are dropped. The interpolate helpers work on the result,
 * so the overlay can read the other race's time, location or heart rate at any course position.
 */
export function alignToCourse(reference: TrackPoint[], other: TrackPoint[], offRouteM?: number): TrackPoint[] {
  return withCoursePositions(reference, other, projectOntoCourse(reference, other, offRouteM));
}

/**
 * How far `other` was behind the reference every `stepM` along the reference course, each race
 * timed from its own start. Matching by GPS position rather than watch distance keeps
 * the watches' different distance errors out of the gap.
 */
export function courseDelta(reference: TrackPoint[], other: TrackPoint[], stepM = 50): CourseDeltaPoint[] {
  const positionsM = projectOntoCourse(reference, other);
  const aligned = withCoursePositions(reference, other, positionsM);
  if (aligned.length === 0) return [];

  const gaps = offRouteGaps(positionsM);
  const firstM = aligned[0].distanceM;
  const lastM = aligned[aligned.length - 1].distanceM;
  const reached = (positionM: number) =>
    positionM >= firstM && positionM <= lastM && !gaps.some((gap) => positionM > gap.fromM && positionM < gap.toM);
  const otherSecAt = (positionM: number) => timeAtDistance(aligned, positionM) - other[0].elapsedSec;
  const referenceSecAt = (positionM: number) => timeAtDistance(reference, positionM) - reference[0].elapsedSec;

  return courseGrid(reference, stepM)
    .filter(reached)
    .map((positionM) => ({ positionM, deltaSec: otherSecAt(positionM) - referenceSecAt(positionM) }));
}

function withCoursePositions(reference: TrackPoint[], other: TrackPoint[], positionsM: (number | null)[]): TrackPoint[] {
  const aligned = other.flatMap((point, index) => {
    const positionM = positionsM[index];
    return positionM == null ? [] : [{ ...point, distanceM: positionM }];
  });
  if (aligned.length === 0) return aligned;

  const first = aligned[0];
  const last = aligned[aligned.length - 1];
  const startM = reference[0].distanceM;
  const finishM = reference[reference.length - 1].distanceM;
  if (first.distanceM - startM <= START_FINISH_SNAP_M) first.distanceM = startM;
  if (finishM - last.distanceM <= START_FINISH_SNAP_M) last.distanceM = finishM;
  return aligned;
}

/** Stretches of course skipped while the other race was off the route or without GPS. */
function offRouteGaps(positionsM: (number | null)[]): CourseGap[] {
  const gaps: CourseGap[] = [];
  let lastMatchedM: number | null = null;
  let missedSinceMatch = false;
  for (const positionM of positionsM) {
    if (positionM == null) {
      missedSinceMatch = true;
      continue;
    }
    if (missedSinceMatch && lastMatchedM != null && positionM - lastMatchedM > MAX_INTERPOLATED_GAP_M) {
      gaps.push({ fromM: lastMatchedM, toM: positionM });
    }
    lastMatchedM = positionM;
    missedSinceMatch = false;
  }
  return gaps;
}
