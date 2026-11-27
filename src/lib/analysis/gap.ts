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

export type GradeProfile = { startM: number; costRatios: number[] };

/** Cost of each 10 m step relative to flat ground, or null when the track has no altitude. */
export function gradeProfile(track: TrackPoint[]): GradeProfile | null {
  const grid = smoothedAltitudeGrid(track);
  if (!grid) return null;

  const smoothed = grid.altitudesM;
  const costRatios = smoothed.slice(0, -1).map((_, step) => {
    const from = Math.max(0, step - SMOOTHING_RADIUS_STEPS);
    const to = Math.min(smoothed.length - 1, step + 1 + SMOOTHING_RADIUS_STEPS);
    const grade = (smoothed[to] - smoothed[from]) / ((to - from) * GRID_STEP_M);
    return minettiCost(grade) / FLAT_COST;
  });
  return { startM: grid.startM, costRatios };
}

/** Pace the span would have taken on flat ground at the same effort. */
export function gradeAdjustedPace(profile: GradeProfile, span: Span): number {
  let flatEquivalentM = 0;
  profile.costRatios.forEach((costRatio, step) => {
    const stepStartM = profile.startM + step * GRID_STEP_M;
    const overlapM = Math.min(span.endDistanceM, stepStartM + GRID_STEP_M) - Math.max(span.startDistanceM, stepStartM);
    if (overlapM > 0) flatEquivalentM += overlapM * costRatio;
  });
  return (span.endSec - span.startSec) / (flatEquivalentM / 1000);
}
