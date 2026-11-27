import type { TrackPoint } from "@/lib/track";

/**
 * Clock time at which the runner first reached `distanceM`, interpolating between
 * samples so segment boundaries don't snap to the watch's recording interval.
 */
export function timeAtDistance(track: TrackPoint[], distanceM: number): number {
  const afterIndex = firstIndexAtOrBeyond(track, distanceM);
  if (afterIndex === 0) return track[0].elapsedSec;

  const before = track[afterIndex - 1];
  const after = track[afterIndex];
  const fraction = (distanceM - before.distanceM) / (after.distanceM - before.distanceM);
  return before.elapsedSec + fraction * (after.elapsedSec - before.elapsedSec);
}

function firstIndexAtOrBeyond(track: TrackPoint[], distanceM: number): number {
  let low = 0;
  let high = track.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (track[mid].distanceM < distanceM) low = mid + 1;
    else high = mid;
  }
  return low;
}
