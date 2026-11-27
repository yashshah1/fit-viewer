import type { TrackPoint } from "@/lib/track";
import { timeAtDistance } from "./interpolate";
import { makeSegment, type Segment } from "./segment";

export type Halves = { first: Segment; second: Segment; diffSec: number };

export function splitHalves(track: TrackPoint[]): Halves {
  const start = track[0];
  const finish = track[track.length - 1];
  const midDistanceM = (start.distanceM + finish.distanceM) / 2;
  const midSec = timeAtDistance(track, midDistanceM);

  const first = makeSegment("firstHalf", "First half", "halves", {
    startDistanceM: start.distanceM,
    endDistanceM: midDistanceM,
    startSec: start.elapsedSec,
    endSec: midSec,
  });
  const second = makeSegment("secondHalf", "Second half", "halves", {
    startDistanceM: midDistanceM,
    endDistanceM: finish.distanceM,
    startSec: midSec,
    endSec: finish.elapsedSec,
  });
  return { first, second, diffSec: second.durationSec - first.durationSec };
}
