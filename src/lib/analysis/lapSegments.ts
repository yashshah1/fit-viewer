import type { TimeSpan, TrackPoint } from "@/lib/track";
import { distanceAtTime } from "./interpolate";
import { makeSegment, type Segment } from "./segment";

/** Laps shorter than this are accidental button presses. */
const MIN_LAP_M = 20;

/** Watch laps clipped to the analysed track, which drops time standing before the start and after the finish. */
export function lapSegments(track: TrackPoint[], laps: TimeSpan[]): Segment[] {
  const trackStartSec = track[0].elapsedSec;
  const trackEndSec = track[track.length - 1].elapsedSec;
  return laps.flatMap((lap, index) => {
    const startSec = Math.max(lap.startSec, trackStartSec);
    const endSec = Math.min(lap.endSec, trackEndSec);
    const startDistanceM = distanceAtTime(track, startSec);
    const endDistanceM = distanceAtTime(track, endSec);
    if (endDistanceM - startDistanceM < MIN_LAP_M) return [];
    return [makeSegment(`lap-${index + 1}`, `Lap ${index + 1}`, "laps", { startDistanceM, endDistanceM, startSec, endSec })];
  });
}
