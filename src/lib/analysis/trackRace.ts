import type { TrackPoint } from "@/lib/track";
import { fitTrackOval, unwrapTrackDistance } from "./trackOval";

/**
 * The race re-measured in track metres, reaching `raceDistanceM` where the watch stopped.
 * Stretches without GPS keep the shape of the watch's own distance, stretched to meet the GPS on
 * either side; a run that starts without GPS is taken to start on the line when the watch started.
 * Null when the run wasn't on a 400 m track.
 */
export function measureOnTrack(track: TrackPoint[], raceDistanceM: number): TrackPoint[] | null {
  const oval = fitTrackOval(track);
  if (!oval) return null;

  const lapDistancesM = unwrapTrackDistance(oval, track);
  const lastFixIndex = lapDistancesM.findLastIndex((distanceM) => distanceM != null);
  const finishIndex = track.length - 1;
  const watchAfterLastFixM = track[finishIndex].distanceM - track[lastFixIndex].distanceM;
  const offsetM = raceDistanceM - lapDistancesM[lastFixIndex]! - watchAfterLastFixM;

  const anchorsM = lapDistancesM.map((distanceM) => (distanceM == null ? undefined : distanceM + offsetM));
  anchorsM[0] ??= 0;
  anchorsM[finishIndex] = raceDistanceM;

  // GPS scatter can step backwards while the runner slows; distances elsewhere assume they never do.
  let furthestM = -Infinity;
  return fillBetweenAnchors(track, anchorsM).flatMap((distanceM, index) => {
    furthestM = Math.max(furthestM, distanceM);
    return furthestM < 0 ? [] : [{ ...track[index], distanceM: furthestM }];
  });
}

function fillBetweenAnchors(track: TrackPoint[], anchorsM: (number | undefined)[]): number[] {
  const filledM = [...anchorsM];
  let previous = 0;
  for (let next = 1; next < track.length; next++) {
    if (anchorsM[next] == null) continue;
    const from = track[previous];
    const to = track[next];
    const watchSpanM = to.distanceM - from.distanceM;
    for (let index = previous + 1; index < next; index++) {
      const share =
        watchSpanM > 0
          ? (track[index].distanceM - from.distanceM) / watchSpanM
          : (track[index].elapsedSec - from.elapsedSec) / (to.elapsedSec - from.elapsedSec);
      filledM[index] = anchorsM[previous]! + share * (anchorsM[next]! - anchorsM[previous]!);
    }
    previous = next;
  }
  return filledM as number[];
}
