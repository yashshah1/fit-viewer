import type { TrackPoint } from "@/lib/track";

/**
 * Total climb and descent. Altitude jitters by fractions of a metre between samples,
 * so a change only counts once it moves more than `thresholdM` from the last counted level;
 * a 1 m threshold on raw barometric altitude matches Garmin's own totals.
 */
export function elevationChange(track: TrackPoint[], thresholdM = 1): { ascentM: number; descentM: number } {
  let ascentM = 0;
  let descentM = 0;
  let levelM: number | undefined;
  for (const { altitudeM } of track) {
    if (altitudeM == null) continue;
    if (levelM == null) {
      levelM = altitudeM;
    } else if (altitudeM - levelM > thresholdM) {
      ascentM += altitudeM - levelM;
      levelM = altitudeM;
    } else if (levelM - altitudeM > thresholdM) {
      descentM += levelM - altitudeM;
      levelM = altitudeM;
    }
  }
  return { ascentM, descentM };
}
