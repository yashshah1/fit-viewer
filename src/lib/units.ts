export type Units = "km" | "mi";

export const isUnits = (value: unknown): value is Units => value === "km" || value === "mi";

export const METRES_PER_UNIT: Record<Units, number> = { km: 1000, mi: 1609.344 };

export function formatDistance(distanceM: number, units: Units, digits = 2): string {
  return (distanceM / METRES_PER_UNIT[units]).toFixed(digits);
}

/** Paces are stored per km; this converts to seconds per mile when needed. */
export function paceInUnits(secPerKm: number, units: Units): number {
  return (secPerKm * METRES_PER_UNIT[units]) / 1000;
}
