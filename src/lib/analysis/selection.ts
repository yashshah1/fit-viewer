import type { TrackPoint } from "@/lib/track";
import type { GradeProfile } from "./gap";
import { timeAtDistance } from "./interpolate";
import { makeSegment, type Segment } from "./segment";
import { segmentStats } from "./segmentStats";

export type DistanceRange = { startDistanceM: number; endDistanceM: number };

/** A stretch the user picked on the chart, with the same stats as every other row. */
export function selectionSegment(track: TrackPoint[], range: DistanceRange, profile: GradeProfile | null): Segment {
  const span = {
    ...range,
    startSec: timeAtDistance(track, range.startDistanceM),
    endSec: timeAtDistance(track, range.endDistanceM),
  };
  return { ...makeSegment("selection", "Selection", "selection", span), ...segmentStats(track, span, profile) };
}
