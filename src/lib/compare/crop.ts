import type { DistanceRange } from "@/lib/analysis/selection";
import { croppedTrack } from "@/lib/cropRace";
import { haversineM } from "@/lib/geo";
import type { TrackPoint } from "@/lib/track";
import { courseMismatch, projectOntoCourse, SAME_START_M } from "./projectOntoCourse";

/** Which of the two races to crop so they cover the same stretch. */
export type CropSide = "reference" | "comparison";
export type CropPlan = { side: CropSide; range: DistanceRange };

/**
 * When one race covers only part of the other's route, such as a half run along a marathon's second half
 * or a 10k through the middle of it, the stretch of the longer race to crop to so both cover the same road.
 * Null when neither lies along the other. Ranges are in the longer race's own `distanceM`.
 */
export function cropToSharedStretch(reference: TrackPoint[], comparison: TrackPoint[]): CropPlan | null {
  // Cropping the comparison leaves the race on screen as it is, so it's tried first.
  const comparisonRange = sharedStretch(comparison, reference);
  if (comparisonRange) return { side: "comparison", range: comparisonRange };
  const referenceRange = sharedStretch(reference, comparison);
  return referenceRange ? { side: "reference", range: referenceRange } : null;
}

/**
 * The stretch of `whole` that `part` ran, or null when `part` doesn't lie along it. Each time `whole`
 * passes near `part`'s start is tried in turn, so a lapped course still finds the right pass.
 */
export function sharedStretch(whole: TrackPoint[], part: TrackPoint[]): DistanceRange | null {
  const partStart = part.find(hasPosition);
  if (!partStart) return null;

  for (const startIndex of passesNear(whole, partStart)) {
    const tail = whole.slice(startIndex);
    const positionsM = projectOntoCourse(tail, part).filter((positionM) => positionM != null);
    if (positionsM.length === 0) continue;
    // Reduced rather than spread: an ultra has more samples than a call can take as arguments.
    const endDistanceM = positionsM.reduce((furthestM, positionM) => Math.max(furthestM, positionM), -Infinity);
    const range = { startDistanceM: tail[0].distanceM, endDistanceM };
    const cropped = croppedTrack(whole, range);
    if (cropped.length >= 2 && courseMismatch(cropped, part) == null && courseMismatch(part, cropped) == null) return range;
  }
  return null;
}

/** For each time the track comes within the start distance of `point`, the index of its closest sample. */
function passesNear(track: TrackPoint[], point: TrackPoint & { lat: number; lon: number }): number[] {
  const closest: number[] = [];
  let passIndex = -1;
  let passGapM = Infinity;
  for (let index = 0; index <= track.length; index++) {
    const sample = track[index];
    const gapM = sample && hasPosition(sample) ? haversineM(sample, point) : Infinity;
    if (gapM <= SAME_START_M) {
      if (gapM < passGapM) [passIndex, passGapM] = [index, gapM];
    } else if (passIndex >= 0) {
      closest.push(passIndex);
      [passIndex, passGapM] = [-1, Infinity];
    }
  }
  return closest;
}

function hasPosition(point: TrackPoint): point is TrackPoint & { lat: number; lon: number } {
  return point.lat != null && point.lon != null;
}
