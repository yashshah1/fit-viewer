import type { TrackPoint } from "@/lib/track";
import { GRID_STEP_M, smoothedAltitudeGrid, SMOOTHING_RADIUS_STEPS } from "./altitudeGrid";
import type { Span } from "./segment";

const MAX_MEASURED_GRADE = 0.45;

/**
 * Energy cost of running in J/kg/m at a grade (rise over run), from Minetti et al. (2002),
 * which measured grades from -45% to +45%.
 */
export function minettiCost(grade: number): number {
  const i = Math.min(MAX_MEASURED_GRADE, Math.max(-MAX_MEASURED_GRADE, grade));
  return 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6;
}

const FLAT_COST = minettiCost(0);

export type GradeProfile = {
  startM: number;
  costRatios: number[];
  /** Running total of flat-equivalent metres at the start of each 10 m step (one more entry than `costRatios`). */
  cumulativeFlatM: number[];
};

const energyCostRatio = (grade: number) => minettiCost(grade) / FLAT_COST;

/** Runners gain at most 12% downhill, at a 9% grade, by the heart rates in Strava's 2017 pace model. */
const BEST_DOWNHILL_GRADE = 0.09;
const BEST_DOWNHILL_GAIN = 0.12;
/** Past that grade braking and footing take over. Fitted to four Squamish trail races, where Strava's curve ran descents too fast. */
const STEEP_DOWNHILL_COST = 4;

/**
 * How much longer a stretch takes at an even effort than flat ground does. Uphill follows energy cost, but
 * downhill energy cost falls to half, a pace nobody holds on a trail.
 */
export function evenEffortCost(grade: number): number {
  if (grade >= 0) return energyCostRatio(grade);
  const downhill = -grade;
  if (downhill <= BEST_DOWNHILL_GRADE) return 1 - BEST_DOWNHILL_GAIN * (downhill / BEST_DOWNHILL_GRADE);
  return 1 - BEST_DOWNHILL_GAIN + (downhill - BEST_DOWNHILL_GRADE) * STEEP_DOWNHILL_COST;
}

/**
 * Cost of each 10 m step relative to flat ground, or null when the track has no altitude. Trail races
 * and course plans pass `evenEffortCost`, since what a hill costs in energy isn't how much it slows people.
 */
export function gradeProfile(track: TrackPoint[], costRatioAt: (grade: number) => number = energyCostRatio): GradeProfile | null {
  const grid = smoothedAltitudeGrid(track);
  if (!grid) return null;

  const smoothed = grid.altitudesM;
  const costRatios = smoothed.slice(0, -1).map((_, step) => {
    const from = Math.max(0, step - SMOOTHING_RADIUS_STEPS);
    const to = Math.min(smoothed.length - 1, step + 1 + SMOOTHING_RADIUS_STEPS);
    const grade = (smoothed[to] - smoothed[from]) / ((to - from) * GRID_STEP_M);
    return costRatioAt(grade);
  });
  const cumulativeFlatM = [0];
  for (const costRatio of costRatios) cumulativeFlatM.push(cumulativeFlatM[cumulativeFlatM.length - 1] + costRatio * GRID_STEP_M);
  return { startM: grid.startM, costRatios, cumulativeFlatM };
}

/**
 * Flat-ground metres that cost the same effort as running from the profile's start to `distanceM`.
 * Outside the altitude grid the course counts as flat.
 */
export function flatEquivalentAt(profile: GradeProfile, distanceM: number): number {
  const offsetM = distanceM - profile.startM;
  if (offsetM <= 0) return offsetM;
  const step = Math.min(Math.floor(offsetM / GRID_STEP_M), profile.costRatios.length);
  const intoStepM = offsetM - step * GRID_STEP_M;
  return profile.cumulativeFlatM[step] + intoStepM * (profile.costRatios[step] ?? 1);
}

/** Pace the span would have taken on flat ground at the same effort. */
export function gradeAdjustedPace(profile: GradeProfile, span: Span): number {
  const flatEquivalentM = flatEquivalentAt(profile, span.endDistanceM) - flatEquivalentAt(profile, span.startDistanceM);
  return (span.endSec - span.startSec) / (flatEquivalentM / 1000);
}
