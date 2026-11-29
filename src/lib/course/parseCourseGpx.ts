import { haversineM, type Position } from "@/lib/geo";
import { TrackParseError } from "@/lib/parse/buildTrack";
import { gpxName, gpxPointElements, pointPosition, readGpxDocument } from "@/lib/parse/gpxDocument";
import type { TrackPoint } from "@/lib/track";

/**
 * A course drawn on the road centreline measures a little off the certified distance, which follows
 * the shortest line. Within this share of the official distance, the gap is drawing error and is stretched away.
 */
const MAX_STRETCH_SHARE = 0.03;

export type CourseRoute = {
  name: string;
  /**
   * The course line with `distanceM` along it from the start, shaped as a track so the course-matching
   * helpers take it as their reference. Times are all zero.
   */
  points: TrackPoint[];
};

type CourseOptions = { fallbackName: string; officialDistanceM?: number };

export function parseCourseGpx(gpxText: string, { fallbackName, officialDistanceM }: CourseOptions): CourseRoute {
  const doc = readGpxDocument(gpxText);
  const positions = withoutRepeats(gpxPointElements(doc).flatMap((point) => pointPosition(point) ?? []));
  if (positions.length < 2) throw new TrackParseError("This GPX has no course line to follow.");

  let distanceM = 0;
  const points = positions.map((position, index) => {
    if (index > 0) distanceM += haversineM(positions[index - 1], position);
    return { elapsedSec: 0, distanceM, lat: position.lat, lon: position.lon };
  });
  return { name: gpxName(doc) ?? fallbackName, points: stretchToOfficial(points, officialDistanceM) };
}

/** Route tools often repeat a point where two segments join, which would put two points at one distance. */
function withoutRepeats(positions: Position[]): Position[] {
  return positions.filter(
    (position, index) => index === 0 || position.lat !== positions[index - 1].lat || position.lon !== positions[index - 1].lon,
  );
}

function stretchToOfficial(points: TrackPoint[], officialDistanceM: number | undefined): TrackPoint[] {
  const lengthM = points[points.length - 1].distanceM;
  if (officialDistanceM == null || Math.abs(lengthM / officialDistanceM - 1) > MAX_STRETCH_SHARE) return points;
  const scale = officialDistanceM / lengthM;
  return points.map((point) => ({ ...point, distanceM: point.distanceM * scale }));
}
