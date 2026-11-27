import type { TrackPoint } from "@/lib/track";

export class TrackParseError extends Error {}

export type TimedSample = { timeMs: number; distanceM: number; lat?: number; lon?: number };

export function buildTrack(samples: TimedSample[]): TrackPoint[] {
  if (samples.length < 2) {
    throw new TrackParseError("The file has no timed samples to analyze.");
  }
  const sorted = [...samples].sort((a, b) => a.timeMs - b.timeMs);
  const startMs = sorted[0].timeMs;
  let maxDistanceM = 0;
  return sorted.map(({ timeMs, distanceM, lat, lon }) => {
    // GPS correction occasionally reports a slightly shorter distance than the
    // previous sample; holding the high-water mark keeps distance-to-time lookups unambiguous.
    maxDistanceM = Math.max(maxDistanceM, distanceM);
    return { elapsedSec: (timeMs - startMs) / 1000, distanceM: maxDistanceM, lat, lon };
  });
}
