import { flatEquivalentAt, type GradeProfile } from "@/lib/analysis/gap";
import { formatDuration } from "@/lib/format";
import type { TrackPoint } from "@/lib/track";

export type PacingStrategy = "even-pace" | "even-effort" | "negative-split";

export type GhostPlan = {
  targetSec: number;
  strategy: PacingStrategy;
  /** How much faster the second half is; only used by "negative-split". */
  negativeSplitSec: number;
};

export function ghostName(plan: GhostPlan): string {
  const strategy = {
    "even-pace": "even pace",
    "even-effort": "even effort",
    "negative-split": `negative split by ${formatDuration(plan.negativeSplitSec)}`,
  }[plan.strategy];
  return `Ghost ${formatDuration(plan.targetSec)} (${strategy})`;
}

/**
 * A runner who follows the plan exactly on this race's course. It keeps the route so the map
 * and course matching still work, but drops sensor readings that the plan can't know.
 */
export function ghostTrack(reference: TrackPoint[], plan: GhostPlan, profile: GradeProfile | null): TrackPoint[] {
  const startM = reference[0].distanceM;
  const finishM = reference[reference.length - 1].distanceM;
  const shareOfTargetAt = shareOfTarget(plan, startM, finishM, profile);
  return reference.map(({ distanceM, lat, lon, altitudeM }) => ({
    distanceM,
    lat,
    lon,
    altitudeM,
    elapsedSec: reference[0].elapsedSec + plan.targetSec * shareOfTargetAt(distanceM),
  }));
}

/** Fraction of the target time the plan has used up on reaching `distanceM`. */
function shareOfTarget(plan: GhostPlan, startM: number, finishM: number, profile: GradeProfile | null) {
  const raceM = finishM - startM;
  if (plan.strategy === "even-effort" && profile) {
    const startFlatM = flatEquivalentAt(profile, startM);
    const totalFlatM = flatEquivalentAt(profile, finishM) - startFlatM;
    return (distanceM: number) => (flatEquivalentAt(profile, distanceM) - startFlatM) / totalFlatM;
  }
  if (plan.strategy === "negative-split") {
    const firstHalfShare = (plan.targetSec + plan.negativeSplitSec) / 2 / plan.targetSec;
    return (distanceM: number) => {
      const raceShare = (distanceM - startM) / raceM;
      return raceShare <= 0.5
        ? firstHalfShare * (raceShare / 0.5)
        : firstHalfShare + (1 - firstHalfShare) * ((raceShare - 0.5) / 0.5);
    };
  }
  return (distanceM: number) => (distanceM - startM) / raceM;
}
