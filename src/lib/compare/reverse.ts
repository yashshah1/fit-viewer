import { reversedTrack } from "@/lib/reverseTrack";
import type { TrackPoint } from "@/lib/track";
import { isSameCourseBothWays } from "./projectOntoCourse";

/** Whether `other` ran the reference's course the other way round, checked both ways like a same-direction match. */
export function isReversedCourse(reference: TrackPoint[], other: TrackPoint[]): boolean {
  return isSameCourseBothWays(reference, reversedTrack(other));
}
