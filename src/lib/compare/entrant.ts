import { analyzeRace, detectRaceType } from "@/lib/analysis/analyzeRace";
import type { GradeProfile } from "@/lib/analysis/gap";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import type { CourseRoute } from "@/lib/course/parseCourseGpx";
import { snapToCourse } from "@/lib/course/snapToCourse";
import type { LoadedRace } from "@/lib/loadedRace";
import { reversedTrack } from "@/lib/reverseTrack";
import type { TrackPoint } from "@/lib/track";
import { formatDistance, type Units } from "@/lib/units";
import {
  alignmentNote,
  buildComparison,
  buildSharedStretchComparison,
  type Comparison,
  type ComparisonNames,
} from "./comparison";
import { cropToSharedStretch, rangeByTime, type SharedRoute, type SharedStretch } from "./crop";
import { ghostName, ghostTrack, type GhostPlan } from "./ghost";
import { isSameCourseBothWays } from "./projectOntoCourse";
import { isReversedCourse } from "./reverse";

/** How another race's route relates to the open race's. Anything but "direct" needs the user to say how to compare them. */
export type RouteMatch = { kind: "direct" } | { kind: "reverse" } | { kind: "shared"; route: SharedRoute };

/** "direct" covers both the same course and two that have nothing in common, which are compared as different courses. */
export function matchRoutes(reference: TrackPoint[], other: TrackPoint[]): RouteMatch {
  if (isSameCourseBothWays(reference, other)) return { kind: "direct" };
  // Only worth cropping for if it isn't simply this course run the other way.
  if (isReversedCourse(reference, other)) return { kind: "reverse" };
  const route = cropToSharedStretch(reference, other);
  return route ? { kind: "shared", route } : { kind: "direct" };
}

/** The compared race snapped onto a course of its own, picked for it rather than for this race. */
export type OwnCourseSnap = { courseName: string; track: TrackPoint[] };

/**
 * On this race's course both races are snapped onto the same line, so their distances already agree and lining
 * up by distance is exact. A race on another course can be snapped onto its own; failing that, it's lined up by
 * GPS position or watch distance against this race.
 */
export function buildRaceComparison(
  reference: TrackPoint[],
  race: LoadedRace,
  names: ComparisonNames,
  course: CourseRoute | null,
  isReversed: boolean,
  ownCourseSnap: OwnCourseSnap | null,
): Comparison {
  if (isReversed) {
    // Played backwards, it runs this race's direction, so everything below lines it up as usual.
    const reversedNames = { ...names, name: `${names.name} (reversed)` };
    const comparison = buildRaceComparison(reference, { ...race, track: reversedTrack(race.track) }, reversedNames, course, false, null);
    return { ...comparison, note: `Reversed to run this race's direction. ${noteFor(comparison)}` };
  }
  const snapped = course && snapToCourse(race.track, course);
  if (course && snapped && "track" in snapped) {
    const comparison = buildComparison(reference, trackAlongCourse(snapped.track), names, "distance");
    return { ...comparison, note: `Both measured along ${course.name}` };
  }
  if (ownCourseSnap) {
    const comparison = buildComparison(reference, trackAlongCourse(ownCourseSnap.track), names);
    const note = course
      ? `Each measured along its own course: ${course.name} and ${ownCourseSnap.courseName}`
      : `${names.name} measured along ${ownCourseSnap.courseName}. ${noteFor(comparison)}`;
    return { ...comparison, note };
  }
  const comparison = buildComparison(reference, watchTrack(race.track), names);
  return course ? { ...comparison, note: `${names.name} doesn't fit ${course.name}. ${noteFor(comparison)}` } : comparison;
}

/**
 * Both races whole, compared over the stretch of route they shared. `shared` was found on each race as loaded,
 * so it's moved by clock time onto the tracks being compared, which may be trimmed, scaled or snapped onto a course.
 */
export function buildSharedRaceComparison(
  reference: TrackPoint[],
  loadedReference: TrackPoint[],
  race: LoadedRace,
  names: ComparisonNames,
  shared: SharedStretch,
  ownCourseSnap: OwnCourseSnap | null,
): Comparison {
  const otherTrack = ownCourseSnap ? trackAlongCourse(ownCourseSnap.track) : watchTrack(race.track);
  const comparison = buildSharedStretchComparison(
    reference,
    otherTrack,
    { reference: rangeByTime(loadedReference, shared.reference, reference), comparison: rangeByTime(race.track, shared.comparison, otherTrack) },
    names,
  );
  return { ...comparison, note: "Shared stretch only: lined up by GPS position, timed from where the routes meet" };
}

/** The ghost runs this race's own course, so lining up by distance is exact. */
export function buildGhostComparison(reference: TrackPoint[], plan: GhostPlan, profile: GradeProfile | null): Comparison {
  const names = { name: ghostName(plan), label: "Ghost", referenceLabel: "You" };
  const comparison = buildComparison(reference, ghostTrack(reference, plan, profile), names, "distance");
  return { ...comparison, note: "Runs this race's course at the planned pace" };
}

/** Says the races were cropped, ahead of how they were lined up. */
export function withCropNote(comparison: Comparison): Comparison {
  return { ...comparison, note: `Cropped to the stretch both races ran. ${noteFor(comparison)}` };
}

/** Each race's time under its short label, usually its year; `scope` says over what, "overall" or a shared stretch. */
export type ComparisonTotals = { referenceLabel: string; referenceSec: number; label: string; otherSec: number; scope: string };

/**
 * Each race's time over what was compared: the whole race, or just the stretch of route both ran. The other race's
 * follows from the gap where the comparison ends, which is timed the same way as this race. Null when nothing lined up.
 */
export function comparisonTotals(comparison: Comparison, reference: TrackPoint[], totalSec: number, units: Units): ComparisonTotals | null {
  const lastDelta = comparison.delta.at(-1);
  if (!lastDelta) return null;
  const { referenceLabel, label, sharedRange } = comparison;
  if (!sharedRange) return { referenceLabel, referenceSec: totalSec, label, otherSec: totalSec + lastDelta.deltaSec, scope: "overall" };
  const { startDistanceM, endDistanceM } = sharedRange;
  const referenceSec = timeAtDistance(reference, endDistanceM) - timeAtDistance(reference, startDistanceM);
  const scope = `over the shared ${formatDistance(endDistanceM - startDistanceM, units)} ${units}`;
  return { referenceLabel, referenceSec, label, otherSec: referenceSec + lastDelta.deltaSec, scope };
}

const noteFor = (comparison: Comparison) => comparison.note ?? alignmentNote(comparison.alignment);

const watchTrack = (track: TrackPoint[]) => analyzeRace(track, detectRaceType(track), "watch").measuredTrack;

/** `track` is already snapped onto a course, so its distances are course distances. */
const trackAlongCourse = (track: TrackPoint[]) => analyzeRace(track, detectRaceType(track), "course").measuredTrack;
