import { reversedTrack } from "@/lib/reverseTrack";
import type { TrackPoint } from "@/lib/track";
import { courseMismatch } from "./projectOntoCourse";

/** Whether `other` ran the reference's course the other way round, checked both ways like a same-direction match. */
export function isReversedCourse(reference: TrackPoint[], other: TrackPoint[]): boolean {
  const reversed = reversedTrack(other);
  return courseMismatch(reference, reversed) == null && courseMismatch(reversed, reference) == null;
}
