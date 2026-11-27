import type { TrackPoint } from "@/lib/track";
import { formatDistance, type Units } from "@/lib/units";
import { makeSegment, type Segment } from "./segment";

/** Well below even steep hiking pace. */
const STOPPED_SPEED_MPS = 0.3;
/** A few steps around an aid-station table shouldn't split one stop into several. */
const MERGE_GAP_SEC = 10;
const MIN_STOP_SEC = 60;

/**
 * Whether the runner was standing still on the way to each point. Judged by speed rather than
 * cadence, because watches log cadence 0 for many moving seconds. The first point has no interval.
 */
export function stoppedFlags(track: TrackPoint[]): boolean[] {
  return track.map((point, index) => {
    const previous = track[index - 1];
    if (!previous) return false;
    // Watch distance advances in steps, so distance over one second reads 0 for many moving seconds.
    const speedMps =
      point.speedMps ?? (point.distanceM - previous.distanceM) / (point.elapsedSec - previous.elapsedSec);
    return speedMps < STOPPED_SPEED_MPS;
  });
}

export function movingSec(track: TrackPoint[]): number {
  const flags = stoppedFlags(track);
  const totalSec = track[track.length - 1].elapsedSec - track[0].elapsedSec;
  const stoppedSec = track.reduce(
    (sum, point, index) => (flags[index] ? sum + point.elapsedSec - track[index - 1].elapsedSec : sum),
    0,
  );
  return totalSec - stoppedSec;
}

/** Stops of a minute or more, which on a trail race are mostly aid stations. */
export function stopSegments(track: TrackPoint[], units: Units): Segment[] {
  return stoppedRuns(track)
    .filter(({ first, last }) => track[last].elapsedSec - track[first].elapsedSec >= MIN_STOP_SEC)
    .map(({ first, last }, index) => {
      const startDistanceM = track[first].distanceM;
      const label = `Stop at ${units} ${formatDistance(startDistanceM, units, 1)}`;
      return makeSegment(`stop-${index + 1}`, label, "stops", {
        startDistanceM,
        endDistanceM: track[last].distanceM,
        startSec: track[first].elapsedSec,
        endSec: track[last].elapsedSec,
      });
    });
}

/** Point indices bounding each stretch of standing still, with short moving gaps merged in. */
function stoppedRuns(track: TrackPoint[]): { first: number; last: number }[] {
  const flags = stoppedFlags(track);
  const runs: { first: number; last: number }[] = [];
  flags.forEach((isStopped, index) => {
    if (!isStopped) return;
    const previousRun = runs[runs.length - 1];
    if (previousRun && track[index - 1].elapsedSec - track[previousRun.last].elapsedSec < MERGE_GAP_SEC) {
      previousRun.last = index;
    } else {
      runs.push({ first: index - 1, last: index });
    }
  });
  return runs;
}
