import { fromPlanar, toPlanar, type PlanarPoint } from "@/lib/geo";
import { mean } from "@/lib/mean";
import type { TrackPoint } from "@/lib/track";
import type { LatLon } from "./interpolate";

/** A World Athletics 400 m track, measured along the line 0.30 m outside the lane-1 kerb. */
const STRAIGHT_M = 84.39;
const BEND_RADIUS_M = 36.8;
export const LAP_M = 2 * STRAIGHT_M + 2 * Math.PI * BEND_RADIUS_M;

/** Fixes outside this band around the lane-1 line are off the track, allowing for eight lanes and GPS error. */
const ON_TRACK_MIN_OFFSET_M = -5;
const ON_TRACK_MAX_OFFSET_M = 12;
const MIN_ON_TRACK_SHARE = 0.8;
/** Fewer laps than this could be a loop of a park that happens to be track-shaped. */
const MIN_LAPS = 3;
/** Rules out road races cheaply before fitting: a track fits inside this radius. */
const MAX_TRACK_RADIUS_M = 100;
/** Fixes further than this from the track still count, but only this much, so one bad fix can't drag the fit. */
const OUTLIER_OFFSET_M = 10;
/** Each round searches ±3 steps around the best pose so far, then narrows. */
const REFINE_STEPS = [
  { metres: 4, radians: 0.04 },
  { metres: 1, radians: 0.01 },
  { metres: 0.25, radians: 0.0025 },
];

/** Where the track's centre is, in metres from `origin`, and which way its straights point. */
export type TrackOval = { origin: LatLon; centre: PlanarPoint; headingRad: number };

type Fix = TrackPoint & { lat: number; lon: number };
/** Metres along the straights (u) and across them (v), from the track's centre. */
type OvalPoint = { u: number; v: number };

/** The 400 m track this race was run on, or null when most of it wasn't on one. */
export function fitTrackOval(track: TrackPoint[]): TrackOval | null {
  const fixes = track.filter(hasPosition);
  if (fixes.length === 0) return null;
  const origin: LatLon = [mean(fixes.map((fix) => fix.lat))!, mean(fixes.map((fix) => fix.lon))!];
  const points = fixes.map((fix) => toPlanar([fix.lat, fix.lon], origin));
  if (shareOf(points, (point) => Math.hypot(point.x, point.y) <= MAX_TRACK_RADIUS_M) < MIN_ON_TRACK_SHARE) return null;

  const oval = refine(points, { origin, centre: { x: 0, y: 0 }, headingRad: principalAxisRad(points) });
  const isOnTrack = (point: PlanarPoint) => {
    const offsetM = sideOffsetM(toOvalPoint(oval, point));
    return offsetM >= ON_TRACK_MIN_OFFSET_M && offsetM <= ON_TRACK_MAX_OFFSET_M;
  };
  if (shareOf(points, isOnTrack) < MIN_ON_TRACK_SHARE) return null;

  const trackDistancesM = unwrapTrackDistance(oval, track).filter((distanceM) => distanceM != null);
  return (trackDistancesM.at(-1) ?? 0) >= MIN_LAPS * LAP_M ? oval : null;
}

/**
 * Distance run along the lane-1 line since the first GPS fix, at every sample with GPS.
 * Each fix is moved sideways onto lane 1, so a runner in lane 2 is credited with lane-1 metres,
 * which is how the race distance is measured too.
 */
export function unwrapTrackDistance(oval: TrackOval, track: TrackPoint[]): (number | undefined)[] {
  const positionsM = lapPositions(oval, track);
  const direction = travelDirection(positionsM);
  let previous: { index: number; positionM: number } | undefined;
  let totalM = 0;
  return track.map((point, index) => {
    const positionM = positionsM[index];
    if (positionM == null) return undefined;
    if (previous) {
      const stepM = wrapToHalfLap(direction * (positionM - previous.positionM));
      // After a GPS dropout the lap count is ambiguous; the watch's distance says how many went by.
      const watchStepM = point.distanceM - track[previous.index].distanceM;
      totalM += stepM + LAP_M * Math.round((watchStepM - stepM) / LAP_M);
    }
    previous = { index, positionM };
    return totalM;
  });
}

/**
 * Puts samples recorded without GPS where the runner must have been, given how far around the
 * track they'd run, so every stretch of the race can be shown on the map.
 */
export function fillPositionsOnOval(oval: TrackOval, track: TrackPoint[], trackDistancesM: number[]): TrackPoint[] {
  const positionsM = lapPositions(oval, track);
  const direction = travelDirection(positionsM);
  const firstFixIndex = positionsM.findIndex((positionM) => positionM != null);
  return track.map((point, index) => {
    if (hasPosition(point)) return point;
    const metresFromFirstFix = trackDistancesM[index] - trackDistancesM[firstFixIndex];
    const lapPosition = positionsM[firstFixIndex]! + direction * metresFromFirstFix;
    const [lat, lon] = fromPlanar(fromOvalPoint(oval, pointOnLaneOne(lapPosition)), oval.origin);
    return { ...point, lat, lon };
  });
}

function lapPositions(oval: TrackOval, track: TrackPoint[]): (number | undefined)[] {
  return track.map((point) =>
    hasPosition(point) ? lapPositionM(toOvalPoint(oval, toPlanar([point.lat, point.lon], oval.origin))) : undefined,
  );
}

/** Most tracks are run anticlockwise, but warm-down laps and some meets go the other way. */
function travelDirection(positionsM: (number | undefined)[]): 1 | -1 {
  const present = positionsM.filter((positionM) => positionM != null);
  let netM = 0;
  for (let index = 1; index < present.length; index++) netM += wrapToHalfLap(present[index] - present[index - 1]);
  return netM >= 0 ? 1 : -1;
}

function refine(points: PlanarPoint[], start: TrackOval): TrackOval {
  let best = start;
  let bestMisfit = misfit(points, best);
  for (const step of REFINE_STEPS) {
    const around = best;
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        for (let k = -3; k <= 3; k++) {
          const candidate = {
            origin: around.origin,
            centre: { x: around.centre.x + i * step.metres, y: around.centre.y + j * step.metres },
            headingRad: around.headingRad + k * step.radians,
          };
          const candidateMisfit = misfit(points, candidate);
          if (candidateMisfit < bestMisfit) [best, bestMisfit] = [candidate, candidateMisfit];
        }
      }
    }
  }
  return best;
}

function misfit(points: PlanarPoint[], oval: TrackOval): number {
  return points.reduce((sum, point) => sum + Math.min(sideOffsetM(toOvalPoint(oval, point)) ** 2, OUTLIER_OFFSET_M ** 2), 0);
}

/** The direction the points spread furthest, which on a track is along the straights. */
function principalAxisRad(points: PlanarPoint[]): number {
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const { x, y } of points) {
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  return Math.atan2(2 * xy, xx - yy) / 2;
}

function toOvalPoint(oval: TrackOval, point: PlanarPoint): OvalPoint {
  const dx = point.x - oval.centre.x;
  const dy = point.y - oval.centre.y;
  const cos = Math.cos(oval.headingRad);
  const sin = Math.sin(oval.headingRad);
  return { u: dx * cos + dy * sin, v: -dx * sin + dy * cos };
}

function fromOvalPoint(oval: TrackOval, { u, v }: OvalPoint): PlanarPoint {
  const cos = Math.cos(oval.headingRad);
  const sin = Math.sin(oval.headingRad);
  return { x: oval.centre.x + u * cos - v * sin, y: oval.centre.y + u * sin + v * cos };
}

/** How far outside the lane-1 line a point is; negative on the infield. */
function sideOffsetM({ u, v }: OvalPoint): number {
  const halfStraightM = STRAIGHT_M / 2;
  if (Math.abs(u) <= halfStraightM) return Math.abs(v) - BEND_RADIUS_M;
  return Math.hypot(Math.abs(u) - halfStraightM, v) - BEND_RADIUS_M;
}

/** Metres anticlockwise along the lane-1 line, from the start of the bend at the +u end. */
function lapPositionM({ u, v }: OvalPoint): number {
  const halfStraightM = STRAIGHT_M / 2;
  const bendM = Math.PI * BEND_RADIUS_M;
  if (u > halfStraightM) return (Math.atan2(v, u - halfStraightM) + Math.PI / 2) * BEND_RADIUS_M;
  if (u < -halfStraightM) {
    const angle = Math.atan2(v, u + halfStraightM) - Math.PI / 2;
    return bendM + STRAIGHT_M + (angle < 0 ? angle + 2 * Math.PI : angle) * BEND_RADIUS_M;
  }
  if (v >= 0) return bendM + (halfStraightM - u);
  return 2 * bendM + STRAIGHT_M + (u + halfStraightM);
}

/** The inverse of lapPositionM: the point on the lane-1 line that far around the lap. */
function pointOnLaneOne(positionM: number): OvalPoint {
  const halfStraightM = STRAIGHT_M / 2;
  const bendM = Math.PI * BEND_RADIUS_M;
  const intoLapM = ((positionM % LAP_M) + LAP_M) % LAP_M;
  if (intoLapM < bendM) {
    const angle = intoLapM / BEND_RADIUS_M - Math.PI / 2;
    return { u: halfStraightM + BEND_RADIUS_M * Math.cos(angle), v: BEND_RADIUS_M * Math.sin(angle) };
  }
  if (intoLapM < bendM + STRAIGHT_M) return { u: halfStraightM - (intoLapM - bendM), v: BEND_RADIUS_M };
  if (intoLapM < 2 * bendM + STRAIGHT_M) {
    const angle = (intoLapM - bendM - STRAIGHT_M) / BEND_RADIUS_M + Math.PI / 2;
    return { u: -halfStraightM + BEND_RADIUS_M * Math.cos(angle), v: BEND_RADIUS_M * Math.sin(angle) };
  }
  return { u: -halfStraightM + (intoLapM - 2 * bendM - STRAIGHT_M), v: -BEND_RADIUS_M };
}

function wrapToHalfLap(metres: number): number {
  return metres - LAP_M * Math.round(metres / LAP_M);
}

function shareOf<T>(items: T[], predicate: (item: T) => boolean): number {
  return items.filter(predicate).length / items.length;
}

function hasPosition(point: TrackPoint): point is Fix {
  return point.lat != null && point.lon != null;
}
