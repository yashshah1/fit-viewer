import type { TrackPoint } from "@/lib/track";
import { formatDistance, METRES_PER_UNIT, type Units } from "@/lib/units";
import { timeAtDistance } from "./interpolate";
import { makeSegment, type Segment } from "./segment";

/** Ignore a leftover shorter than this at the finish; it's GPS overshoot, not a split. */
const MIN_FINAL_SPLIT_M = 5;

export function unitSplits(track: TrackPoint[], units: Units): Segment[] {
  const unitM = METRES_PER_UNIT[units];
  const startM = track[0].distanceM;
  const finishM = track[track.length - 1].distanceM;
  const name = units === "km" ? "Km" : "Mile";
  const splits: Segment[] = [];

  for (let number = 1, fromM = startM; finishM - fromM >= MIN_FINAL_SPLIT_M; number++, fromM += unitM) {
    const toM = Math.min(fromM + unitM, finishM);
    const isPartial = toM - fromM < unitM - MIN_FINAL_SPLIT_M;
    const label = isPartial ? `Last ${formatDistance(toM - fromM, units)} ${units}` : `${name} ${number}`;
    splits.push(
      makeSegment(`split-${number}`, label, "splits", {
        startDistanceM: fromM,
        endDistanceM: toM,
        startSec: timeAtDistance(track, fromM),
        endSec: timeAtDistance(track, toM),
      }),
    );
  }
  return splits;
}
