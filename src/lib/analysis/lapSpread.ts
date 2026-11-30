import type { Segment } from "./segment";

/** A part lap left by GPS overshoot or a late watch start is shorter than this and isn't a lap. */
const MIN_FULL_LAP_M = 395;

/** How evenly a track race was paced: its fastest and slowest whole laps and how far lap times strayed. */
export type LapSpread = { fastest: Segment; slowest: Segment; stdDevSec: number };

/** Null with fewer than two whole laps, when there's nothing to compare. */
export function lapSpread(laps: Segment[]): LapSpread | null {
  const fullLaps = laps.filter((lap) => lap.endDistanceM - lap.startDistanceM >= MIN_FULL_LAP_M);
  if (fullLaps.length < 2) return null;
  const byTime = [...fullLaps].sort((a, b) => a.durationSec - b.durationSec);
  const meanSec = fullLaps.reduce((sum, lap) => sum + lap.durationSec, 0) / fullLaps.length;
  const variance = fullLaps.reduce((sum, lap) => sum + (lap.durationSec - meanSec) ** 2, 0) / fullLaps.length;
  return { fastest: byTime[0], slowest: byTime[byTime.length - 1], stdDevSec: Math.sqrt(variance) };
}
