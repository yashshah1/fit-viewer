import { haversineM } from "@/lib/geo";
import type { TrackPoint } from "@/lib/track";
import { COURSE_LIBRARY, type LibraryCourse } from "./library";

/** A library course as `GET /api/courses` lists it, with where to fetch its line. */
export type LibraryCourseListing = LibraryCourse & { gpxUrl: string };

/** Corrals and GPS put a watch's first and last fixes a few hundred metres from the mats. */
const SAME_ENDPOINT_M = 1000;
/**
 * Many races start and finish their shorter distances at the same place as the marathon,
 * so the watch's distance has to be near the course's too. GPS adds about 3% at worst.
 */
const SAME_DISTANCE_SHARE = 0.1;

export function courseLibraryListings(): LibraryCourseListing[] {
  return COURSE_LIBRARY.map((course) => ({ ...course, gpxUrl: `/courses/${course.id}.gpx` }));
}

/**
 * The library course this race most likely ran, or null. Only a guess to offer: snapping onto the course
 * checks the whole route before it's used.
 */
export function matchLibraryCourse<Course extends LibraryCourse>(track: TrackPoint[], courses: Course[]): Course | null {
  const located = track.filter((point): point is TrackPoint & { lat: number; lon: number } => point.lat != null && point.lon != null);
  if (located.length < 2) return null;
  const start = located[0];
  const finish = located[located.length - 1];
  const watchDistanceM = track[track.length - 1].distanceM - track[0].distanceM;
  return (
    courses.find(
      (course) =>
        haversineM(start, course.start) <= SAME_ENDPOINT_M &&
        haversineM(finish, course.finish) <= SAME_ENDPOINT_M &&
        Math.abs(watchDistanceM / course.officialDistanceM - 1) <= SAME_DISTANCE_SHARE,
    ) ?? null
  );
}
