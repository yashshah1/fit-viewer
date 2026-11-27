import type { TrackPoint } from "@/lib/track";

const ORIGIN_LAT = 48.42;
const ORIGIN_LON = -123.37;
const METRES_PER_DEGREE_LAT = (6_371_000 * Math.PI) / 180;

export type RoutePoint = { x: number; y: number };

/**
 * A run along planar waypoints (metres east and north of a fixed origin), one sample every
 * `stepM` at a steady pace. `watchScale` stretches the recorded distance the way GPS error does.
 */
export function trackAlong(
  waypoints: RoutePoint[],
  { stepM = 4, secPerKm = 240, watchScale = 1 }: { stepM?: number; secPerKm?: number; watchScale?: number } = {},
): (TrackPoint & { lat: number; lon: number })[] {
  return samplesAlong(waypoints, stepM).map(({ x, y, pathM }) => ({
    elapsedSec: (pathM * secPerKm) / 1000,
    distanceM: pathM * watchScale,
    ...toLatLon({ x, y }),
  }));
}

export function toLatLon({ x, y }: RoutePoint): { lat: number; lon: number } {
  return {
    lat: ORIGIN_LAT + y / METRES_PER_DEGREE_LAT,
    lon: ORIGIN_LON + x / (METRES_PER_DEGREE_LAT * Math.cos((ORIGIN_LAT * Math.PI) / 180)),
  };
}

function samplesAlong(waypoints: RoutePoint[], stepM: number): (RoutePoint & { pathM: number })[] {
  const samples = [{ ...waypoints[0], pathM: 0 }];
  let legStartM = 0;
  for (let index = 1; index < waypoints.length; index++) {
    const from = waypoints[index - 1];
    const to = waypoints[index];
    const legM = Math.hypot(to.x - from.x, to.y - from.y);
    for (let pathM = samples[samples.length - 1].pathM + stepM; pathM <= legStartM + legM; pathM += stepM) {
      const fraction = (pathM - legStartM) / legM;
      samples.push({ x: from.x + fraction * (to.x - from.x), y: from.y + fraction * (to.y - from.y), pathM });
    }
    legStartM += legM;
  }
  return samples;
}
