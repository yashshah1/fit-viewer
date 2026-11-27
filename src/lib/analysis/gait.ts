import type { Gait, GaitSpan, TrackPoint } from "@/lib/track";
import { stoppedFlags } from "./stops";

/** Seconds spent in each gait. */
export type GaitTotals = Record<Gait, number>;

/** Below this a trail runner is power-hiking; running cadence rarely drops under it. */
const MIN_RUN_CADENCE_SPM = 140;
/** Brief cadence flickers inside a longer stretch of running or hiking aren't gait changes. */
const MAJORITY_RADIUS_SEC = 15;

/** Prefers the watch's own run/walk detection; null when neither it nor cadence is available. */
export function gaitTotals(track: TrackPoint[], watchGaits: GaitSpan[]): GaitTotals | null {
  return watchGaits.length > 0 ? totalsFromWatch(watchGaits) : totalsFromCadence(track);
}

/** Not clipped to the analysed track, so the totals match what Garmin Connect shows. */
function totalsFromWatch(watchGaits: GaitSpan[]): GaitTotals {
  const totals: GaitTotals = { run: 0, hike: 0, stand: 0 };
  for (const { gait, startSec, endSec } of watchGaits) totals[gait] += endSec - startSec;
  return totals;
}

function totalsFromCadence(track: TrackPoint[]): GaitTotals | null {
  const stopped = stoppedFlags(track);
  const readings = track.map((point, index): Gait | null => {
    if (stopped[index]) return "stand";
    // Watches log cadence 0 for many moving seconds, so zero means "no reading", not standing.
    if (!point.cadenceSpm) return null;
    return point.cadenceSpm >= MIN_RUN_CADENCE_SPM ? "run" : "hike";
  });
  if (!readings.some((gait) => gait === "run" || gait === "hike")) return null;

  const gaits = majorityFilter(track, fillFromNearestReading(track, readings));
  const totals: GaitTotals = { run: 0, hike: 0, stand: 0 };
  gaits.forEach((gait, index) => {
    if (index > 0) totals[gait] += track[index].elapsedSec - track[index - 1].elapsedSec;
  });
  return totals;
}

/** Points without a cadence reading take the gait of the nearest moving point that has one. */
function fillFromNearestReading(track: TrackPoint[], readings: (Gait | null)[]): Gait[] {
  const isMoving = (gait: Gait | null) => gait === "run" || gait === "hike";
  const readingBefore: (number | null)[] = [];
  for (let index = 0, last: number | null = null; index < readings.length; index++) {
    if (isMoving(readings[index])) last = index;
    readingBefore[index] = last;
  }
  const readingAfter: (number | null)[] = [];
  for (let index = readings.length - 1, next: number | null = null; index >= 0; index--) {
    if (isMoving(readings[index])) next = index;
    readingAfter[index] = next;
  }

  const secondsBetween = (from: number, to: number | null) =>
    to == null ? Infinity : Math.abs(track[to].elapsedSec - track[from].elapsedSec);
  return readings.map((gait, index) => {
    if (gait) return gait;
    const before = readingBefore[index];
    const after = readingAfter[index];
    const nearest = secondsBetween(index, before) <= secondsBetween(index, after) ? before : after;
    return readings[nearest!]!;
  });
}

/** Each moving point takes whichever of run or hike covers more of the surrounding 31 seconds. */
function majorityFilter(track: TrackPoint[], gaits: Gait[]): Gait[] {
  let windowStart = 0;
  let windowEnd = 0;
  let runCount = 0;
  let hikeCount = 0;
  const count = (gait: Gait, change: number) => {
    if (gait === "run") runCount += change;
    if (gait === "hike") hikeCount += change;
  };
  return gaits.map((gait, index) => {
    const timeSec = track[index].elapsedSec;
    while (windowEnd < gaits.length && track[windowEnd].elapsedSec <= timeSec + MAJORITY_RADIUS_SEC) {
      count(gaits[windowEnd++], 1);
    }
    while (track[windowStart].elapsedSec < timeSec - MAJORITY_RADIUS_SEC) count(gaits[windowStart++], -1);
    if (gait === "stand") return "stand";
    return runCount >= hikeCount ? "run" : "hike";
  });
}
