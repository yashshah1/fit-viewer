import { haversineM, type Position } from "@/lib/geo";
import type { ActivitySummary } from "./types";

const YEARS_BACK = 5;
/** Races move by a week or two between years, e.g. "the second Sunday of October". */
const WINDOW_PAD_DAYS = 21;
/** Watches tend to measure a race long, rarely short. */
const MIN_DISTANCE_RATIO = 0.97;
const MAX_DISTANCE_RATIO = 1.05;
/** Start corrals and GPS warm-up put the same race's starts a few hundred metres apart. */
const MAX_START_GAP_M = 1000;

export type EpochRange = { after: number; before: number };
export type RaceIdentity = { distanceM: number; start: Position | null };

/**
 * Date windows around the race's anniversary in each other year: five years back plus any later
 * years up to today. Strava can only filter by date, so one narrow window per year costs one request.
 */
export function anniversaryWindows(raceStartMs: number, nowMs = Date.now()): EpochRange[] {
  const raceYear = new Date(raceStartMs).getUTCFullYear();
  const currentYear = new Date(nowMs).getUTCFullYear();
  const windows: EpochRange[] = [];
  for (let year = currentYear; year >= raceYear - YEARS_BACK; year--) {
    if (year === raceYear) continue;
    const anniversary = new Date(raceStartMs);
    anniversary.setUTCFullYear(year);
    const padMs = WINDOW_PAD_DAYS * 24 * 60 * 60 * 1000;
    const afterMs = anniversary.getTime() - padMs;
    if (afterMs > nowMs) continue;
    windows.push({ after: Math.floor(afterMs / 1000), before: Math.ceil(Math.min(anniversary.getTime() + padMs, nowMs) / 1000) });
  }
  return windows;
}

/** A similar distance from the same start; a race without GPS can only be matched on distance. */
export function isSameRace(candidate: ActivitySummary, race: RaceIdentity): boolean {
  const distanceRatio = candidate.distanceM / race.distanceM;
  if (distanceRatio < MIN_DISTANCE_RATIO || distanceRatio > MAX_DISTANCE_RATIO) return false;
  if (!race.start) return true;
  return candidate.start != null && haversineM(candidate.start, race.start) <= MAX_START_GAP_M;
}
