import type { Segment } from "@/lib/analysis/segment";

/** Aid stations sit at the same place each year; GPS and where the runner paused put stops this far apart. */
const MAX_STOP_GAP_M = 500;

/** How long each race stopped at one place: the open race's null, or another's id missing, where it didn't stop there. */
export type StopTimes = { referenceSec: number | null; otherSecById: Map<string, number> };

/**
 * Pairs every race's stops by course position, so the Stops table can show how long each one spent at the same
 * aid station. Each race's stops must be on the reference's distance axis (the aligned track). A place the
 * reference ran straight past gets a row of its own; rows come back in course order.
 */
export function matchStops(referenceStops: Segment[], stopsById: Map<string, Segment[]>): { segments: Segment[]; times: Map<string, StopTimes> } {
  const segments = [...referenceStops];
  const times = new Map<string, StopTimes>(referenceStops.map((stop) => [stop.id, { referenceSec: stop.durationSec, otherSecById: new Map() }]));
  for (const [raceId, stops] of stopsById) {
    const matchFor = closestPairs(segments, stops);
    for (const [row, stop] of matchFor) times.get(row.id)!.otherSecById.set(raceId, stop.durationSec);
    const matched = new Set(matchFor.values());
    for (const stop of stops.filter((candidate) => !matched.has(candidate))) {
      const row = { ...stop, id: `other-${raceId}-${stop.id}` };
      segments.push(row);
      times.set(row.id, { referenceSec: null, otherSecById: new Map([[raceId, stop.durationSec]]) });
    }
  }
  return { segments: segments.sort((a, b) => a.startDistanceM - b.startDistanceM), times };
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
