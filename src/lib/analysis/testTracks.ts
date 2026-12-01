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

/** One point per second, moving at each stretch's speed in turn. */
export function trackFromStretches(stretches: [durationSec: number, speedMps: number][]): TrackPoint[] {
  const track: TrackPoint[] = [{ elapsedSec: 0, distanceM: 0 }];
  for (const [durationSec, speedMps] of stretches) {
    for (let second = 0; second < durationSec; second++) {
      const previous = track[track.length - 1];
      track.push({ elapsedSec: previous.elapsedSec + 1, distanceM: previous.distanceM + speedMps });
    }
  }
  return track;
}
