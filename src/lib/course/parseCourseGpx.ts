import { positionAtDistance } from "@/lib/analysis/interpolate";
import { haversineM, type Position } from "@/lib/geo";
import { TrackParseError } from "@/lib/parse/buildTrack";
import { gpxName, gpxPointElements, numberFromChild, pointPosition, readGpxDocument } from "@/lib/parse/gpxDocument";
import type { TrackPoint } from "@/lib/track";

/**
 * A course drawn on the road centreline measures a little off the certified distance, which follows
 * the shortest line. Within this share of the official distance, the gap is drawing error and is stretched away.
 */
const MAX_STRETCH_SHARE = 0.03;

export type CourseRoute = {
  name: string;
  /** Set for a course from the library, which a reload can fetch again. */
  libraryId?: string;
  /**
   * The course line with `distanceM` along it from the start, shaped as a track so the course-matching
   * helpers take it as their reference. Times are all zero.
   */
  points: TrackPoint[];
};

export function parseCourseGpx(gpxText: string, fallbackName: string): CourseRoute {
  const doc = readGpxDocument(gpxText);
  const positions = withoutRepeats(
    gpxPointElements(doc).flatMap((point) => {
      const position = pointPosition(point);
      return position ? [{ ...position, altitudeM: numberFromChild(point, "ele") }] : [];
    }),
  );
  if (positions.length < 2) throw new TrackParseError("This GPX has no course line to follow.");

  let distanceM = 0;
  const points = positions.map((position, index) => {
    if (index > 0) distanceM += haversineM(positions[index - 1], position);
    return { elapsedSec: 0, distanceM, ...position };
  });
  return { name: gpxName(doc) ?? fallbackName, points };
}

/** The course measured to finish exactly on the official distance, when it's close enough that the gap is drawing error. */
export function stretchCourse(course: CourseRoute, officialDistanceM: number | undefined): CourseRoute {
  const lengthM = course.points[course.points.length - 1].distanceM;
  if (officialDistanceM == null || Math.abs(lengthM / officialDistanceM - 1) > MAX_STRETCH_SHARE) return course;
  const scale = officialDistanceM / lengthM;
  return { ...course, points: course.points.map((point) => ({ ...point, distanceM: point.distanceM * scale })) };
}

/** The course up to `endM` along it, ending exactly there. */
export function cutCourseAt(course: CourseRoute, endM: number): CourseRoute {
  const [lat, lon] = positionAtDistance(course.points, endM) ?? [undefined, undefined];
  const kept = course.points.filter((point) => point.distanceM < endM);
  return { ...course, points: [...kept, { elapsedSec: 0, distanceM: endM, lat, lon }] };
}

/** Route tools often repeat a point where two segments join, which would put two points at one distance. */
function withoutRepeats<T extends Position>(positions: T[]): T[] {
  return positions.filter(
    (position, index) => index === 0 || position.lat !== positions[index - 1].lat || position.lon !== positions[index - 1].lon,
  );
}
