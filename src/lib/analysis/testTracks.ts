import type { TrackPoint } from "@/lib/track";

/** Builds a track sampled every `stepM` metres, with pace looked up per sample. */
export function trackFromPace(
  totalDistanceM: number,
  paceSecPerKmAt: (distanceM: number) => number,
  stepM = 10,
): TrackPoint[] {
  const track: TrackPoint[] = [{ elapsedSec: 0, distanceM: 0 }];
  for (let distanceM = stepM; distanceM <= totalDistanceM + 1e-9; distanceM += stepM) {
    const previous = track[track.length - 1];
    const stepSec = (paceSecPerKmAt(distanceM - stepM / 2) * stepM) / 1000;
    track.push({ elapsedSec: previous.elapsedSec + stepSec, distanceM });
  }
  return track;
}
