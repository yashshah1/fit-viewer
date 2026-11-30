import type { TrackPoint } from "@/lib/track";
import { courseMismatch } from "./projectOntoCourse";

/**
 * A race run the other way round, played backwards so it travels the reference's direction.
 * Each sample keeps its place and readings; its distance and time count back from the finish, so
 * at any point along the road the elapsed time is what the runner took over the road behind it in the
 * reference's direction (the stretch they ran last). Timing a stretch, a split or the whole race gives
 * the time they took over that same road; the finish still shows the full race time.
 */
export function reversedTrack(track: TrackPoint[]): TrackPoint[] {
  if (track.length === 0) return track;
  const first = track[0];
  const last = track[track.length - 1];
  return track.toReversed().map((point) => ({
    ...point,
    elapsedSec: first.elapsedSec + last.elapsedSec - point.elapsedSec,
    distanceM: first.distanceM + last.distanceM - point.distanceM,
  }));
}

/** Whether `other` ran the reference's course the other way round, checked both ways like a same-direction match. */
export function isReversedCourse(reference: TrackPoint[], other: TrackPoint[]): boolean {
  const reversed = reversedTrack(other);
  return courseMismatch(reference, reversed) == null && courseMismatch(reversed, reference) == null;
}
