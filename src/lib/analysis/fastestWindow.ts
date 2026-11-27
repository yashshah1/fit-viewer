import type { TrackPoint } from "@/lib/track";
import { timeAtDistance } from "./interpolate";
import { makeSegment, type Segment, type SegmentId } from "./segment";

type Span = { startDistanceM: number; endDistanceM: number; startSec: number; endSec: number };

/**
 * Quickest stretch of `lengthM` anywhere in the race, or null if the race is shorter.
 * Time is piecewise linear in distance, so the quickest stretch always starts or ends
 * on a sample; trying every sample as a start and as an end covers both cases.
 */
export function fastestWindow(
  track: TrackPoint[],
  lengthM: number,
  id: SegmentId,
  label: string,
): Segment | null {
  const totalDistanceM = track[track.length - 1].distanceM;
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
      if (!best || candidate.endSec - candidate.startSec < best.endSec - best.startSec) {
        best = candidate;
      }
    }
  }

  return best && makeSegment(id, label, best);
}
