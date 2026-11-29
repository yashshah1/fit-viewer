import type { Segment } from "@/lib/analysis/segment";

/** Aid stations sit at the same place each year; GPS and where the runner paused put stops this far apart. */
const MAX_STOP_GAP_M = 500;

/** Null where that race didn't stop at this place. */
export type StopTimes = { referenceSec: number | null; otherSec: number | null };

/**
 * Pairs each race's stops by course position, so the Stops table can show how long each race spent
 * at the same aid station. `otherStops` must be on the reference's distance axis (the aligned track).
 * Stops only one race made get a row of their own; rows come back in course order.
 */
export function matchStops(referenceStops: Segment[], otherStops: Segment[]): { segments: Segment[]; times: Map<string, StopTimes> } {
  const matchFor = closestPairs(referenceStops, otherStops);
  const matchedOthers = new Set(matchFor.values());
  const times = new Map<string, StopTimes>();
  for (const stop of referenceStops) {
    times.set(stop.id, { referenceSec: stop.durationSec, otherSec: matchFor.get(stop)?.durationSec ?? null });
  }
  const otherOnly = otherStops.filter((stop) => !matchedOthers.has(stop)).map((stop) => ({ ...stop, id: `other-${stop.id}` }));
  for (const stop of otherOnly) times.set(stop.id, { referenceSec: null, otherSec: stop.durationSec });
  const segments = [...referenceStops, ...otherOnly].sort((a, b) => a.startDistanceM - b.startDistanceM);
  return { segments, times };
}

/** Closest pairs first, each stop used once, so a near neighbour can't take another stop's aid station. */
function closestPairs(referenceStops: Segment[], otherStops: Segment[]): Map<Segment, Segment> {
  const candidates = referenceStops
    .flatMap((reference) => otherStops.map((other) => ({ reference, other, gapM: Math.abs(other.startDistanceM - reference.startDistanceM) })))
    .filter(({ gapM }) => gapM <= MAX_STOP_GAP_M)
    .sort((a, b) => a.gapM - b.gapM);
  const matchFor = new Map<Segment, Segment>();
  const usedOthers = new Set<Segment>();
  for (const { reference, other } of candidates) {
    if (matchFor.has(reference) || usedOthers.has(other)) continue;
    matchFor.set(reference, other);
    usedOthers.add(other);
  }
  return matchFor;
}
