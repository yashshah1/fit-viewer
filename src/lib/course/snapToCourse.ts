import { distanceAtTime, positionAtDistance } from "@/lib/analysis/interpolate";
import { alignToCourse } from "@/lib/compare/courseDelta";
import { courseMismatch, type CourseMismatch } from "@/lib/compare/projectOntoCourse";
import type { TrackPoint } from "@/lib/track";
import type { CourseRoute } from "./parseCourseGpx";

/** Big races start runners from corrals up to a kilometre behind the line, and many start their watch there. */
const CORRAL_START_M = 1000;
/**
 * Between tall buildings GPS fixes land 30–60 m from the road the runner was on. The course is known
 * to be right, so those fixes still say how far along it the runner was.
 */
const OFF_ROUTE_M = 60;
/** A run that stops well short of the finish is a different, shorter race on part of the course. */
const MIN_COVERED_SHARE = 0.9;

export type CourseFitProblem = CourseMismatch | { reason: "partial-course"; coveredShare: number };

export type SnapResult = { track: TrackPoint[] } | { problem: CourseFitProblem };

/**
 * The race with each sample moved to where it was along the course: `distanceM` becomes course distance
 * and the position sits on the course line, so splits follow the course rather than the watch's GPS drift.
 * Samples off the route or without GPS are placed by time between the nearest matched samples.
 */
export function snapToCourse(track: TrackPoint[], course: CourseRoute): SnapResult {
  const mismatch = courseMismatch(course.points, track, CORRAL_START_M);
  if (mismatch) return { problem: mismatch };

  const aligned = alignToCourse(course.points, track, OFF_ROUTE_M);
  const courseLengthM = course.points[course.points.length - 1].distanceM;
  const coveredShare = aligned.length < 2 ? 0 : (aligned[aligned.length - 1].distanceM - aligned[0].distanceM) / courseLengthM;
  if (coveredShare < MIN_COVERED_SHARE) return { problem: { reason: "partial-course", coveredShare } };

  return {
    track: track.map((point) => {
      const distanceM = distanceAtTime(aligned, point.elapsedSec);
      const [lat, lon] = positionAtDistance(course.points, distanceM) ?? [point.lat, point.lon];
      return { ...point, distanceM, lat, lon };
    }),
  };
}
