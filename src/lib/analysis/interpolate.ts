import type { TrackPoint } from "@/lib/track";

/**
 * Clock time at which the runner first reached `distanceM`, interpolating between
 * samples so segment boundaries don't snap to the watch's recording interval.
 */
export function timeAtDistance(track: TrackPoint[], distanceM: number): number {
  const afterIndex = firstIndexAtOrBeyond(track, distanceM);
  if (afterIndex === 0) return track[0].elapsedSec;

  const before = track[afterIndex - 1];
  const after = track[afterIndex];
  const fraction = (distanceM - before.distanceM) / (after.distanceM - before.distanceM);
  return before.elapsedSec + fraction * (after.elapsedSec - before.elapsedSec);
}

/** Distance covered at a clock time, for converting watch laps (recorded by time) into stretches of course. */
export function distanceAtTime(track: TrackPoint[], elapsedSec: number): number {
  return valueAtTime(track, (index) => track[index].distanceM, elapsedSec);
}

/** A running total kept alongside the track, read at a clock time that may fall between two samples. */
export function valueAtTime(track: TrackPoint[], valueAt: (index: number) => number, elapsedSec: number): number {
  let low = 0;
  let high = track.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (track[mid].elapsedSec < elapsedSec) low = mid + 1;
    else high = mid;
  }
  const after = track[low];
  const before = track[low - 1];
  if (!before || after.elapsedSec <= elapsedSec) return valueAt(low);
  const fraction = (elapsedSec - before.elapsedSec) / (after.elapsedSec - before.elapsedSec);
  return valueAt(low - 1) + fraction * (valueAt(low) - valueAt(low - 1));
}

export type LatLon = [lat: number, lon: number];

/** GPS positions covering a stretch of the race, with ends interpolated so a highlight starts and stops at the exact distances. */
export function pathBetween(track: TrackPoint[], startDistanceM: number, endDistanceM: number): LatLon[] {
  const inside = track
    .filter((point) => point.distanceM > startDistanceM && point.distanceM < endDistanceM)
    .flatMap(toLatLon);
  const start = positionAtDistance(track, startDistanceM);
  const end = positionAtDistance(track, endDistanceM);
  return [...(start ? [start] : []), ...inside, ...(end ? [end] : [])];
}

/** Closer together than this, points on a drawn route can't be told apart until the map is zoomed to a single street corner. */
const ROUTE_SPACING_M = 5;

/**
 * The whole route for drawing, without the points a watch recording every second leaves a metre or two apart.
 * The map redraws every point at each step of a zoom, and six ultras have about 300,000, enough to make zooming stutter.
 */
export function routePath(track: TrackPoint[]): LatLon[] {
  let lastM = -Infinity;
  const kept = track.filter((point, index) => {
    if (point.lat == null || (point.distanceM - lastM < ROUTE_SPACING_M && index < track.length - 1)) return false;
    lastM = point.distanceM;
    return true;
  });
  return kept.flatMap(toLatLon);
}

export function positionAtDistance(track: TrackPoint[], distanceM: number): LatLon | null {
  const afterIndex = firstIndexAtOrBeyond(track, distanceM);
  const after = track[afterIndex];
  const before = track[afterIndex - 1];
  if (!before || before.distanceM === after.distanceM) return toLatLon(after)[0] ?? null;
  if (before.lat == null || before.lon == null || after.lat == null || after.lon == null) return null;

  const fraction = (distanceM - before.distanceM) / (after.distanceM - before.distanceM);
  return [before.lat + fraction * (after.lat - before.lat), before.lon + fraction * (after.lon - before.lon)];
}

function toLatLon(point: TrackPoint): LatLon[] {
  return point.lat != null && point.lon != null ? [[point.lat, point.lon]] : [];
}

function firstIndexAtOrBeyond(track: TrackPoint[], distanceM: number): number {
  let low = 0;
  let high = track.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (track[mid].distanceM < distanceM) low = mid + 1;
    else high = mid;
  }
  return low;
}
