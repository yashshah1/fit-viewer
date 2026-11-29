import { haversineM, type Position } from "../../src/lib/geo.ts";

export { haversineM, type Position };

export type PlanarPoint = { x: number; y: number };

const METRES_PER_DEGREE_LAT = (6_371_008.8 * Math.PI) / 180;

export function pathLengthM(path: Position[]): number {
  let lengthM = 0;
  for (let index = 1; index < path.length; index++) lengthM += haversineM(path[index - 1], path[index]);
  return lengthM;
}

/** Metres east and north of `origin`; flat-earth error stays under a metre across a city-sized course. */
export function planarProjection(origin: Position): (position: Position) => PlanarPoint {
  const metresPerDegreeLon = METRES_PER_DEGREE_LAT * Math.cos((origin.lat * Math.PI) / 180);
  return ({ lat, lon }) => ({
    x: (lon - origin.lon) * metresPerDegreeLon,
    y: (lat - origin.lat) * METRES_PER_DEGREE_LAT,
  });
}

export function distanceToSegmentM(point: PlanarPoint, from: PlanarPoint, to: PlanarPoint): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  const clamped = Math.min(1, Math.max(0, t));
  return Math.hypot(point.x - (from.x + clamped * dx), point.y - (from.y + clamped * dy));
}

export function resample(path: Position[], stepM: number): Position[] {
  const samples: Position[] = [path[0]];
  let carriedM = 0;
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1];
    const to = path[index];
    const segmentM = haversineM(from, to);
    let alongM = stepM - carriedM;
    while (alongM <= segmentM) {
      samples.push(interpolate(from, to, alongM / segmentM));
      alongM += stepM;
    }
    carriedM = segmentM - (alongM - stepM);
  }
  const last = path[path.length - 1];
  if (haversineM(samples[samples.length - 1], last) > 0.01) samples.push(last);
  return samples;
}

export function interpolate(from: Position, to: Position, fraction: number): Position {
  return { lat: from.lat + (to.lat - from.lat) * fraction, lon: from.lon + (to.lon - from.lon) * fraction };
}

export type BoundingBox = { south: number; west: number; north: number; east: number };

export function boundingBox(path: Position[], marginDegrees: number): BoundingBox {
  const lats = path.map((position) => position.lat);
  const lons = path.map((position) => position.lon);
  return {
    south: Math.min(...lats) - marginDegrees,
    west: Math.min(...lons) - marginDegrees,
    north: Math.max(...lats) + marginDegrees,
    east: Math.max(...lons) + marginDegrees,
  };
}

export function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))];
}
