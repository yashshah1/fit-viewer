import type { TrackPoint } from "@/lib/track";
import { formatDistance, METRES_PER_UNIT, type Units } from "@/lib/units";
import { timeAtDistance } from "./interpolate";
import { makeSegment, type Segment } from "./segment";

/** Ignore a leftover shorter than this at the finish; it's GPS overshoot, not a split. */
const MIN_FINAL_SPLIT_M = 5;

export type TrackSplitName = "400 m" | "800 m" | "1 km" | "Mile";

/**
 * Laps and 800s are timed at the finish line, as on a track, so a 5000's odd 200 m (or whatever a
 * late watch start left) is the first row. Km and mile splits count from the start.
 */
const TRACK_SPLITS: Record<TrackSplitName, { lengthM: number; from: "start" | "finish" }> = {
  "400 m": { lengthM: 400, from: "finish" },
  "800 m": { lengthM: 800, from: "finish" },
  "1 km": { lengthM: 1000, from: "start" },
  Mile: { lengthM: METRES_PER_UNIT.mi, from: "start" },
};
export const TRACK_SPLIT_NAMES = Object.keys(TRACK_SPLITS) as TrackSplitName[];
export const isTrackSplitName = (value: unknown): value is TrackSplitName => TRACK_SPLIT_NAMES.some((name) => name === value);

export function unitSplits(track: TrackPoint[], units: Units): Segment[] {
  const unitM = METRES_PER_UNIT[units];
  const name = units === "km" ? "Km" : "Mile";
  return pieces(boundariesFromStart(track, unitM)).map(([fromM, toM], index) => {
    const isPartial = toM - fromM < unitM - MIN_FINAL_SPLIT_M;
    const label = isPartial ? `Last ${formatDistance(toM - fromM, units)} ${units}` : `${name} ${index + 1}`;
    return makeSegment(`split-${index + 1}`, label, "splits", span(track, fromM, toM));
  });
}

/** Each row is named by the distance at its end, the way splits are called out from the rail. */
export function trackSplits(track: TrackPoint[], splitName: TrackSplitName): Segment[] {
  const { lengthM, from } = TRACK_SPLITS[splitName];
  const boundariesM = from === "start" ? boundariesFromStart(track, lengthM) : boundariesFromFinish(track, lengthM);
  return pieces(boundariesM).map(([fromM, toM], index) =>
    makeSegment(`split-${lengthM}-${index + 1}`, `${Math.round(toM)} m`, "splits", span(track, fromM, toM)),
  );
}

function boundariesFromStart(track: TrackPoint[], lengthM: number): number[] {
  const startM = track[0].distanceM;
  const finishM = track[track.length - 1].distanceM;
  const boundariesM = [];
  for (let atM = startM; finishM - atM >= MIN_FINAL_SPLIT_M; atM += lengthM) boundariesM.push(atM);
  return [...boundariesM, finishM];
}

function boundariesFromFinish(track: TrackPoint[], lengthM: number): number[] {
  const startM = track[0].distanceM;
  const finishM = track[track.length - 1].distanceM;
  const boundariesM = [];
  for (let atM = finishM; atM - startM >= MIN_FINAL_SPLIT_M; atM -= lengthM) boundariesM.push(atM);
  return [startM, ...boundariesM.reverse()];
}

function pieces(boundariesM: number[]): [fromM: number, toM: number][] {
  return boundariesM.slice(1).map((toM, index) => [boundariesM[index], toM]);
}

function span(track: TrackPoint[], fromM: number, toM: number) {
  return { startDistanceM: fromM, endDistanceM: toM, startSec: timeAtDistance(track, fromM), endSec: timeAtDistance(track, toM) };
}
