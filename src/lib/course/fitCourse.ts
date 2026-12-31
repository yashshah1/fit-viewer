import { OFFICIAL_DISTANCE_M, type RaceType } from "@/lib/analysis/analyzeRace";
import { TrackParseError } from "@/lib/parse/buildTrack";
import type { TrackPoint } from "@/lib/track";
import type { LibraryCourseListing } from "./courseLibrary";
import { courseProblemMessage } from "./courseSuggestion";
import { parseCourseGpx, stretchCourse, type CourseRoute } from "./parseCourseGpx";
import { courseEndingWhereRunStopped, snapToCourse } from "./snapToCourse";

/** One race's course: the line picked for it, and what became of the last attempt to pick one. */
export type CourseChoice = {
  /** The course line as drawn; `fitCourse` stretches it to the race type's official distance. */
  loadedCourse: CourseRoute | null;
  /** Why the last course picked couldn't be used: unreadable, or not this run's course. */
  problem: string | null;
  isDismissed: boolean;
};

export const NO_COURSE: CourseChoice = { loadedCourse: null, problem: null, isDismissed: false };

export type CoursePick = { course: CourseRoute } | { problem: string };

/**
 * Reads a course GPX for this race. A course that doesn't fit the race would give meaningless splits, so it's
 * refused with the reason. `fallbackName` names a GPX that doesn't carry a name of its own.
 */
export function readCourse(track: TrackPoint[], gpxText: string, fallbackName: string, libraryId?: string): CoursePick {
  try {
    const course = { ...parseCourseGpx(gpxText, fallbackName), libraryId };
    const snapped = snapToCourse(track, course);
    return "problem" in snapped ? { problem: courseProblemMessage(snapped.problem, course.name) } : { course };
  } catch (error) {
    return { problem: error instanceof TrackParseError ? error.message : "Could not read this file." };
  }
}

export async function fetchLibraryCourse(track: TrackPoint[], listing: LibraryCourseListing): Promise<CoursePick> {
  const response = await fetch(listing.gpxUrl).catch(() => null);
  if (!response?.ok) return { problem: `Could not load the ${listing.name} course.` };
  return readCourse(track, await response.text(), listing.name, listing.id);
}

/** A refused course leaves the one already in use alone. */
export function withPick(choice: CourseChoice, pick: CoursePick): CourseChoice {
  return "course" in pick ? { ...choice, loadedCourse: pick.course, problem: null } : { ...choice, problem: pick.problem };
}

export const withoutProblem = (choice: CourseChoice): CourseChoice => ({ ...choice, problem: null, isDismissed: true });

export function finishedWhereRunStopped(choice: CourseChoice, track: TrackPoint[]): CourseChoice {
  if (!choice.loadedCourse) return choice;
  // A cut course isn't the library's any more, so a reload can't fetch it again.
  return { ...choice, loadedCourse: { ...courseEndingWhereRunStopped(track, choice.loadedCourse), libraryId: undefined } };
}

/** The race snapped onto a course. `shortOfFinishM` is how much of the course was left when the watch stopped. */
export type CourseFit = { course: CourseRoute; snap: { track: TrackPoint[]; shortOfFinishM: number } | null };

/** `snap` is null when the course no longer fits, such as after the race type changed how far it's stretched. */
export function fitCourse(track: TrackPoint[], raceType: RaceType, loadedCourse: CourseRoute): CourseFit {
  const course = stretchCourse(loadedCourse, raceType === "trail" ? undefined : OFFICIAL_DISTANCE_M[raceType]);
  const snapped = snapToCourse(track, course);
  return { course, snap: "track" in snapped ? snapped : null };
}
