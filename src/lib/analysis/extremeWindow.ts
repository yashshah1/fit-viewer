import type { TrackPoint } from "@/lib/track";
import { timeAtDistance } from "./interpolate";
import type { Span } from "./segment";

export type Extreme = "fastest" | "slowest";

/**
 * Quickest or slowest stretch of `lengthM` anywhere in the race, or null if the race is shorter.
 * Time is piecewise linear in distance, so either extreme always starts or ends on a sample;
 * trying every sample as a start and as an end covers both cases.
 */
export function extremeWindow(track: TrackPoint[], lengthM: number, extreme: Extreme): Span | null {
  const totalDistanceM = track[track.length - 1].distanceM;
  const isBetter = (candidate: Span, best: Span) =>
    extreme === "fastest" ? duration(candidate) < duration(best) : duration(candidate) > duration(best);
  let best: Span | null = null;

  for (const point of track) {
    const candidates: Span[] = [];
    if (point.distanceM + lengthM <= totalDistanceM) {
      candidates.push({
        startDistanceM: point.distanceM,
        endDistanceM: point.distanceM + lengthM,
        startSec: point.elapsedSec,
        endSec: timeAtDistance(track, point.distanceM + lengthM),
      });
    }
    if (point.distanceM - lengthM >= track[0].distanceM) {
      candidates.push({
        startDistanceM: point.distanceM - lengthM,
        endDistanceM: point.distanceM,
        startSec: timeAtDistance(track, point.distanceM - lengthM),
        endSec: point.elapsedSec,
      });
    }
    for (const candidate of candidates) {
      if (!best || isBetter(candidate, best)) best = candidate;
    }
  }
  return best;
}

function duration(span: Span): number {
  return span.endSec - span.startSec;
}
