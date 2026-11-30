import type { TrackPoint } from "@/lib/track";
import { fillPositionsOnOval, fitTrackOval, unwrapTrackDistance } from "./trackOval";

/** A run on a 400 m track, with a position at every sample and how far around the track each one was. */
export type LocatedRun = { track: TrackPoint[]; trackDistancesM: number[] };

/**
 * Places the run on its track, reaching `raceDistanceM` where the watch stopped. Stretches without
 * GPS keep the shape of the watch's own distance, stretched to meet the GPS on either side; a run
 * that starts without GPS is taken to start on the line when the watch started.
 * Null when the run wasn't on a 400 m track.
 */
export function locateOnTrack(track: TrackPoint[], raceDistanceM: number): LocatedRun | null {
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
  const trackDistancesM = fillBetweenAnchors(track, anchorsM);
  return { track: fillPositionsOnOval(oval, track, trackDistancesM), trackDistancesM };
}

/** The located run measured in track metres instead of the watch's distance. */
export function inTrackMetres({ track, trackDistancesM }: LocatedRun): TrackPoint[] {
  // GPS scatter can step backwards while the runner slows; distances elsewhere assume they never do.
  let furthestM = -Infinity;
  return track.flatMap((point, index) => {
    furthestM = Math.max(furthestM, trackDistancesM[index]);
    return furthestM < 0 ? [] : [{ ...point, distanceM: furthestM }];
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
