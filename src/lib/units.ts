import { formatDuration } from "@/lib/format";

export type Units = "km" | "mi";

export const isUnits = (value: unknown): value is Units => value === "km" || value === "mi";

export const METRES_PER_UNIT: Record<Units, number> = { km: 1000, mi: 1609.344 };

/** What a pace is given per: a km or mile, or on a track a 400 m lap. */
export type PaceUnit = Units | "400";
const METRES_PER_PACE_UNIT: Record<PaceUnit, number> = { ...METRES_PER_UNIT, "400": 400 };

export function formatDistance(distanceM: number, units: Units, digits = 2): string {
  return (distanceM / METRES_PER_UNIT[units]).toFixed(digits);
}

/** Paces are stored per km; this converts to seconds per mile or per lap when needed. */
export function paceInUnits(secPerKm: number, unit: PaceUnit): number {
  return (secPerKm * METRES_PER_PACE_UNIT[unit]) / 1000;
}

/** Lap paces read as seconds with tenths (88.4), the way track splits are called; others as m:ss. */
export function formatPace(secPerUnit: number, unit: PaceUnit): string {
  return unit === "400" ? secPerUnit.toFixed(1) : formatDuration(secPerUnit);
}
