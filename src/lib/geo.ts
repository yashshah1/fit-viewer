const EARTH_RADIUS_M = 6371008.8;

export type Position = { lat: number; lon: number };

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
