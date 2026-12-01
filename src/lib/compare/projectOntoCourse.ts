import { positionAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import { toPlanar, type PlanarPoint } from "@/lib/geo";
import type { TrackPoint } from "@/lib/track";

/** Fine enough that a straight segment between vertices stays within GPS error of a curving road. */
const VERTEX_SPACING_M = 10;
/** A sample further than this from the route has left the course or lost its GPS fix. */
const OFF_ROUTE_M = 30;
/**
 * Searching only this far past the last match keeps a later pass along the same road out of reach.
 * The window also grows by the runner's distance since that match, so matching resumes after a long detour.
 */
const SEARCH_AHEAD_M = 1500;
/**
 * Cost, per metre, of matching a sample beyond where the runner's own distance says it should be.
 * Near a turnaround both legs are within reach; this keeps an outbound sample off a closer return leg.
 */
const OVERSHOOT_COST_PER_M = 0.5;

/** Two watches started at the same mats are within this of each other. */
export const SAME_START_M = 200;
const SAME_ROUTE_M = 25;
const SAME_ROUTE_SHARE = 0.8;

type Vertex = PlanarPoint & { positionM: number };
type Course = { origin: LatLon; vertices: Vertex[] };
type CourseMatch = { vertexIndex: number; positionM: number; offsetM: number };

/**
 * Where along the reference course each sample of `other` was, in the reference's own `distanceM`
 * so it can be passed straight to `timeAtDistance(reference, …)`. Positions never decrease;
 * samples without GPS or more than `offRouteM` off the route are null. With `giveUpAfterM`, matching
 * stops once `other` has gone that far without touching the route, leaving the rest null; searching
 * on would cost more with every sample, since the window widens to let a long detour rejoin.
 */
export function projectOntoCourse(
  reference: TrackPoint[],
  other: TrackPoint[],
  offRouteM = OFF_ROUTE_M,
  giveUpAfterM = Infinity,
): (number | null)[] {
  return matchToCourse(buildCourse(reference), other, offRouteM, giveUpAfterM).map((match) =>
    match && match.offsetM <= offRouteM ? match.positionM : null,
  );
}

/** Whether two races ran the same route: nearby starts and nearly all of `b` on `a`'s route. */
export function isSameCourse(a: TrackPoint[], b: TrackPoint[]): boolean {
  return courseMismatch(a, b) == null;
}

/** Like `isSameCourse`, but a run covering only part of the other's route (a DNF, or a 10k on a half's course) fails too. */
export function isSameCourseBothWays(a: TrackPoint[], b: TrackPoint[]): boolean {
  return isSameCourse(a, b) && isSameCourse(b, a);
}

export type CourseMismatch =
  | { reason: "no-gps" }
  | { reason: "different-start"; startGapM: number }
  | { reason: "different-route"; onRouteShare: number };

/**
 * Why `b` didn't run `a`'s route, or null when it did. One-way: a shorter `b` along `a`'s route passes.
 * `sameStartM` defaults to two races' watches started near the same mats.
 */
export function courseMismatch(a: TrackPoint[], b: TrackPoint[], sameStartM = SAME_START_M): CourseMismatch | null {
  const startA = a.find(hasPosition);
  const startB = b.find(hasPosition);
  if (!startA || !startB) return { reason: "no-gps" };
  const origin: LatLon = [startA.lat, startA.lon];
  const startGap = toPlanar([startB.lat, startB.lon], origin);
  const startGapM = Math.hypot(startGap.x, startGap.y);
  if (startGapM > sameStartM) return { reason: "different-start", startGapM };

  const matches = matchToCourse(buildCourse(a), b, OFF_ROUTE_M).filter((match) => match != null);
  const onRouteShare = matches.filter((match) => match.offsetM <= SAME_ROUTE_M).length / Math.max(1, matches.length);
  return onRouteShare >= SAME_ROUTE_SHARE ? null : { reason: "different-route", onRouteShare };
}

/** Every `stepM` from the reference start, plus the finish so the grid covers the whole course. */
export function courseGrid(reference: TrackPoint[], stepM: number): number[] {
  const startM = reference[0].distanceM;
  const finishM = reference[reference.length - 1].distanceM;
  const grid: number[] = [];
  for (let positionM = startM; positionM < finishM; positionM += stepM) grid.push(positionM);
  grid.push(finishM);
  return grid;
}

/** The reference route resampled by its own distance, so vertex spacing doesn't depend on the watch's recording rate. */
function buildCourse(reference: TrackPoint[]): Course {
  const located = courseGrid(reference, VERTEX_SPACING_M).flatMap((positionM) => {
    const latLon = positionAtDistance(reference, positionM);
    return latLon ? [{ positionM, latLon }] : [];
  });
  const origin = located[0]?.latLon ?? [0, 0];
  const vertices = located.map(({ positionM, latLon }) => ({ positionM, ...toPlanar(latLon, origin) }));
  return { origin, vertices };
}

/**
 * Walks `other` forward along the course, matching each GPS sample to the nearest segment
 * a little ahead of the previous match. Null for samples without GPS.
 */
function matchToCourse(course: Course, other: TrackPoint[], offRouteM: number, giveUpAfterM = Infinity): (CourseMatch | null)[] {
  const { vertices } = course;
  if (vertices.length < 2) return other.map(() => null);
  let anchor = { vertexIndex: 0, positionM: vertices[0].positionM, otherDistanceM: other[0].distanceM };

  return other.map((point) => {
    if (!hasPosition(point)) return null;
    const coveredM = point.distanceM - anchor.otherDistanceM;
    if (coveredM > giveUpAfterM) return null;
    const searchEnd = Math.min(
      anchor.vertexIndex + Math.ceil((SEARCH_AHEAD_M + coveredM) / VERTEX_SPACING_M),
      vertices.length - 1,
    );
    const sample = toPlanar([point.lat, point.lon], course.origin);
    const match = nearestSegment(vertices, sample, anchor.vertexIndex, searchEnd, anchor.positionM + coveredM);
    if (match.offsetM > offRouteM) return match;

    const positionM = Math.max(match.positionM, anchor.positionM);
    anchor = { vertexIndex: match.vertexIndex, positionM, otherDistanceM: point.distanceM };
    return { ...match, positionM };
  });
}

function nearestSegment(
  vertices: Vertex[],
  sample: PlanarPoint,
  firstIndex: number,
  endIndex: number,
  expectedPositionM: number,
): CourseMatch {
  let best: CourseMatch = { vertexIndex: firstIndex, positionM: vertices[firstIndex].positionM, offsetM: Infinity };
  let bestCost = Infinity;
  for (let index = firstIndex; index < endIndex; index++) {
    const match = projectOntoSegment(vertices, index, sample);
    const cost = match.offsetM + OVERSHOOT_COST_PER_M * Math.max(0, match.positionM - expectedPositionM);
    if (cost < bestCost) [best, bestCost] = [match, cost];
  }
  return best;
}

function projectOntoSegment(vertices: Vertex[], index: number, sample: PlanarPoint): CourseMatch {
  const start = vertices[index];
  const end = vertices[index + 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const rawFraction = lengthSquared === 0 ? 0 : ((sample.x - start.x) * dx + (sample.y - start.y) * dy) / lengthSquared;
  const fraction = Math.min(Math.max(rawFraction, 0), 1);
  return {
    vertexIndex: index,
    positionM: start.positionM + fraction * (end.positionM - start.positionM),
    offsetM: Math.hypot(sample.x - (start.x + fraction * dx), sample.y - (start.y + fraction * dy)),
  };
}

function hasPosition(point: TrackPoint): point is TrackPoint & { lat: number; lon: number } {
  return point.lat != null && point.lon != null;
}
