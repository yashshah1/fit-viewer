import type { LatLon } from "@/lib/analysis/interpolate";

const EARTH_RADIUS_M = 6371008.8;

export type Position = { lat: number; lon: number };
/** Metres east (x) and north (y) of a local origin. */
export type PlanarPoint = { x: number; y: number };

/** Where a track starts, or null for a run without GPS. */
export function firstPosition(track: Partial<Position>[]): Position | null {
  const first = track.find((point) => point.lat != null && point.lon != null);
  return first ? { lat: first.lat!, lon: first.lon! } : null;
}

/** Great-circle distance, accurate to well under a metre between neighbouring GPS fixes. */
export function haversineM(from: Position, to: Position): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(to.lat - from.lat);
  const dLon = toRadians(to.lon - from.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/** Equirectangular projection around `origin`: accurate to well under a metre across a city-sized course. */
export function toPlanar([lat, lon]: LatLon, [originLat, originLon]: LatLon): PlanarPoint {
  const radiansPerDegree = Math.PI / 180;
  return {
    x: (lon - originLon) * radiansPerDegree * EARTH_RADIUS_M * Math.cos(originLat * radiansPerDegree),
    y: (lat - originLat) * radiansPerDegree * EARTH_RADIUS_M,
  };
}

/** The inverse of toPlanar. */
export function fromPlanar({ x, y }: PlanarPoint, [originLat, originLon]: LatLon): LatLon {
  const degreesPerRadian = 180 / Math.PI;
  return [
    originLat + (y / EARTH_RADIUS_M) * degreesPerRadian,
    originLon + (x / (EARTH_RADIUS_M * Math.cos(originLat / degreesPerRadian))) * degreesPerRadian,
  ];
}
