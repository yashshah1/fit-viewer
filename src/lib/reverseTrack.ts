import type { TrackPoint } from "@/lib/track";

/**
 * A track traversed the other way round: points in reverse order, each keeping its place and readings,
 * with distance and time counted back from the old finish. Works on anything shaped as a track: a recorded
 * race (FIT, GPX or Strava) or a course line from a GPX file, whose all-zero times stay zero.
 *
 * For a recorded race this plays it backwards. At any point the elapsed time is what the runner took over
 * the road behind it in the new direction, so timing a stretch or the whole route still gives the time they
 * took over that road, and the finish still shows the full race time.
 */
export function reversedTrack<Point extends TrackPoint>(track: Point[]): Point[] {
  if (track.length === 0) return track;
  const first = track[0];
  const last = track[track.length - 1];
  return track.toReversed().map((point) => ({
    ...point,
    elapsedSec: first.elapsedSec + last.elapsedSec - point.elapsedSec,
    distanceM: first.distanceM + last.distanceM - point.distanceM,
  }));
}
