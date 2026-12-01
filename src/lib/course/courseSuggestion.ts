import { isTrackRace, OFFICIAL_DISTANCE_M, type RaceType } from "@/lib/analysis/analyzeRace";
import type { CourseFitProblem } from "./snapToCourse";

/** Below this, the watch's error moves a split by a second or two, not worth asking about. */
const NOTICEABLE_ERROR_SHARE = 0.01;
/**
 * GPS adds about 3% at worst, between the towers of a city centre. A bigger gap means the race type
 * is wrong (a half shown as a marathon), which a course can't fix.
 */
const MAX_GPS_ERROR_SHARE = 0.1;

/** A run ending closer than this to the course's finish is within GPS and mat-placement error, not worth mentioning. */
export const NOTICEABLE_SHORTFALL_M = 100;

export type DistanceError = { watchDistanceM: number; officialDistanceM: number };

/** The watch's distance against the official one, when it's far enough off that a course would change the splits. */
export function watchDistanceError(raceType: RaceType, watchDistanceM: number): DistanceError | null {
  // Track races and beer miles are measured lap by lap in Official mode; there's no course to load.
  if (raceType === "trail" || raceType === "beer-mile" || isTrackRace(raceType)) return null;
  const officialDistanceM = OFFICIAL_DISTANCE_M[raceType];
  const errorShare = Math.abs(watchDistanceM / officialDistanceM - 1);
  return errorShare > NOTICEABLE_ERROR_SHARE && errorShare <= MAX_GPS_ERROR_SHARE ? { watchDistanceM, officialDistanceM } : null;
}

export function courseProblemMessage(problem: CourseFitProblem, courseName: string): string {
  switch (problem.reason) {
    case "no-gps":
      return `This run has no GPS track to place on ${courseName}.`;
    case "different-start":
      return `${courseName} starts ${(problem.startGapM / 1000).toFixed(1)} km from where this run started.`;
    case "different-route":
      return `Only ${Math.round(problem.onRouteShare * 100)}% of this run follows ${courseName}.`;
    case "partial-course":
      return `This run covers only ${Math.round(problem.coveredShare * 100)}% of ${courseName}.`;
  }
}
