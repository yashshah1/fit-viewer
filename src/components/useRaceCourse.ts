"use client";

import { useMemo, useState } from "react";
import { OFFICIAL_DISTANCE_M, type RaceType } from "@/lib/analysis/analyzeRace";
import { matchLibraryCourse, type LibraryCourseListing } from "@/lib/course/courseLibrary";
import { courseProblemMessage } from "@/lib/course/courseSuggestion";
import { parseCourseGpx, stretchCourse, type CourseRoute } from "@/lib/course/parseCourseGpx";
import { courseEndingWhereRunStopped, snapToCourse } from "@/lib/course/snapToCourse";
import { TrackParseError } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";

/**
 * One race's course line, picked from the library or a GPX file, and the race snapped onto it. A course
 * that doesn't fit the race would give meaningless splits, so it's refused with the reason in `problem`.
 */
export function useRaceCourse(track: TrackPoint[] | null, raceType: RaceType | null, libraryCourses: LibraryCourseListing[]) {
  /** The course line as drawn; `course` stretches it to the race type's official distance. */
  const [loadedCourse, setLoadedCourse] = useState<CourseRoute | null>(null);
  /** Why the last course picked couldn't be used: unreadable, or not this run's course. */
  const [problem, setProblem] = useState<string | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);

  const course = useMemo(
    () => loadedCourse && raceType && stretchCourse(loadedCourse, raceType === "trail" ? undefined : OFFICIAL_DISTANCE_M[raceType]),
    [loadedCourse, raceType],
  );
  const snap = useMemo(() => {
    if (!track || !course) return null;
    const snapped = snapToCourse(track, course);
    return "track" in snapped ? snapped : null;
  }, [track, course]);
  const libraryMatch = useMemo(() => track && matchLibraryCourse(track, libraryCourses), [track, libraryCourses]);

  function applyCourseGpx(gpxText: string, fallbackName: string, libraryId?: string): boolean {
    if (!track) return false;
    try {
      const pickedCourse = { ...parseCourseGpx(gpxText, fallbackName), libraryId };
      const snapped = snapToCourse(track, pickedCourse);
      if ("problem" in snapped) {
        setProblem(courseProblemMessage(snapped.problem, pickedCourse.name));
        return false;
      }
      setLoadedCourse(pickedCourse);
      setProblem(null);
      return true;
    } catch (error) {
      setProblem(error instanceof TrackParseError ? error.message : "Could not read this file.");
      return false;
    }
  }

  /** Resolves false when the course was refused, so the caller only switches to course distances once it's in use. */
  async function loadLibraryCourse(listing: LibraryCourseListing): Promise<boolean> {
    const response = await fetch(listing.gpxUrl).catch(() => null);
    if (!response?.ok) {
      setProblem(`Could not load the ${listing.name} course.`);
      return false;
    }
    return applyCourseGpx(await response.text(), listing.name, listing.id);
  }

  /** Like `loadLibraryCourse`; `fallbackName` names a GPX that doesn't carry a name of its own. */
  async function loadCourseFile(file: File, fallbackName: string): Promise<boolean> {
    return applyCourseGpx(await file.text(), fallbackName);
  }

  function finishWhereRunStopped() {
    if (!track || !loadedCourse) return;
    // A cut course isn't the library's any more, so a reload can't fetch it again.
    setLoadedCourse({ ...courseEndingWhereRunStopped(track, loadedCourse), libraryId: undefined });
  }

  /** A course belongs to the race it was picked for, so a new race starts without one. */
  function reset() {
    setLoadedCourse(null);
    setProblem(null);
    setIsDismissed(false);
  }

  function dismiss() {
    setIsDismissed(true);
    setProblem(null);
  }

  return { loadedCourse, course, snap, libraryMatch, problem, isDismissed, loadLibraryCourse, loadCourseFile, finishWhereRunStopped, reset, dismiss };
}
