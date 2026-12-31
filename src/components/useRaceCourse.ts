"use client";

import { useMemo, useState } from "react";
import type { RaceType } from "@/lib/analysis/analyzeRace";
import { matchLibraryCourse, type LibraryCourseListing } from "@/lib/course/courseLibrary";
import { fetchLibraryCourse, finishedWhereRunStopped, fitCourse, NO_COURSE, readCourse, withPick, type CoursePick } from "@/lib/course/fitCourse";
import type { TrackPoint } from "@/lib/track";

/** One race's course line, picked from the library or a GPX file, and the race snapped onto it. */
export function useRaceCourse(track: TrackPoint[] | null, raceType: RaceType | null, libraryCourses: LibraryCourseListing[]) {
  const [choice, setChoice] = useState(NO_COURSE);
  const { loadedCourse, problem, isDismissed } = choice;

  const fit = useMemo(() => (track && raceType && loadedCourse ? fitCourse(track, raceType, loadedCourse) : null), [track, raceType, loadedCourse]);
  const libraryMatch = useMemo(() => track && matchLibraryCourse(track, libraryCourses), [track, libraryCourses]);

  function applyPick(pick: CoursePick): boolean {
    setChoice((current) => withPick(current, pick));
    return "course" in pick;
  }

  /** Resolves false when the course was refused, so the caller only switches to course distances once it's in use. */
  async function loadLibraryCourse(listing: LibraryCourseListing): Promise<boolean> {
    return track != null && applyPick(await fetchLibraryCourse(track, listing));
  }

  /** Like `loadLibraryCourse`. */
  async function loadCourseFile(file: File, fallbackName: string): Promise<boolean> {
    return track != null && applyPick(readCourse(track, await file.text(), fallbackName));
  }

  function finishWhereRunStopped() {
    if (track) setChoice((current) => finishedWhereRunStopped(current, track));
  }

  /** A course belongs to the race it was picked for, so a new race starts without one. */
  function reset() {
    setChoice(NO_COURSE);
  }

  function dismiss() {
    setChoice((current) => ({ ...current, problem: null, isDismissed: true }));
  }

  return {
    loadedCourse,
    course: fit?.course ?? null,
    snap: fit?.snap ?? null,
    libraryMatch,
    problem,
    isDismissed,
    loadLibraryCourse,
    loadCourseFile,
    finishWhereRunStopped,
    reset,
    dismiss,
  };
}
