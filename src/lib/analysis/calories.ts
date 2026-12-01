import type { TrackPoint } from "@/lib/track";
import { flatEquivalentAt, type GradeProfile } from "./gap";
import { valueAtTime } from "./interpolate";
import type { Segment } from "./segment";

/**
 * A reading counts for at most this long, so the first sample after an auto-pause
 * doesn't credit its power to the whole pause.
 */
const MAX_POWER_SAMPLE_SEC = 10;

/**
 * Effort from the start of the track to each point. Power measures it directly, but watches drop power to zero
 * on some hiked climbs; there it falls back to grade-adjusted metres at the file's own joules per metre.
 */
export function cumulativeEffort(track: TrackPoint[], profile: GradeProfile | null): number[] {
  const flatEquivalentM = (distanceM: number) => (profile ? flatEquivalentAt(profile, distanceM) : distanceM);
  const steps = track.slice(1).map((point, index) => {
    const previous = track[index];
    const powerW = point.powerW ?? 0;
    const sampleSec = Math.min(point.elapsedSec - previous.elapsedSec, MAX_POWER_SAMPLE_SEC);
    return {
      powerJ: powerW > 0 ? powerW * sampleSec : null,
      flatM: Math.max(0, flatEquivalentM(point.distanceM) - flatEquivalentM(previous.distanceM)),
    };
  });

  const powered = steps.filter((step) => step.powerJ != null && step.flatM > 0);
  const poweredJ = powered.reduce((sum, step) => sum + (step.powerJ ?? 0), 0);
  const poweredFlatM = powered.reduce((sum, step) => sum + step.flatM, 0);
  const joulesPerFlatM = poweredFlatM > 0 ? poweredJ / poweredFlatM : 1;

  const cumulative = [0];
  for (const step of steps) {
    cumulative.push(cumulative[cumulative.length - 1] + (step.powerJ ?? joulesPerFlatM * step.flatM));
  }
  return cumulative;
}

/** Watches only record calories for the whole activity, so each row gets the share of effort spent in it. */
export function withCalories(
  segments: Segment[],
  track: TrackPoint[],
  profile: GradeProfile | null,
  totalKcal: number | undefined,
): Segment[] {
  if (!totalKcal || segments.length === 0) return segments;
  const effort = cumulativeEffort(track, profile);
  const totalEffort = effort[effort.length - 1];
  if (totalEffort <= 0) return segments;

  const effortAt = (elapsedSec: number) => valueAtTime(track, (index) => effort[index], elapsedSec);
  return segments.map((segment) => ({
    ...segment,
    caloriesKcal: (totalKcal * (effortAt(segment.endSec) - effortAt(segment.startSec))) / totalEffort,
  }));
}
