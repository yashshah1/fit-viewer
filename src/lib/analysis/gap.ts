import type { TrackPoint } from "@/lib/track";
import type { Span } from "./segment";

const GRID_STEP_M = 10;
/** Barometric altitude moves in 0.2 m steps; smoothing over ±30 m stops those steps reading as 2% grades. */
const SMOOTHING_RADIUS_STEPS = 3;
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
  const withAltitude = track.filter((point) => point.altitudeM != null);
  if (withAltitude.length < 2) return null;

  const startM = withAltitude[0].distanceM;
  const stepCount = Math.floor((withAltitude[withAltitude.length - 1].distanceM - startM) / GRID_STEP_M);
  const altitudes: number[] = [];
  let index = 0;
  for (let step = 0; step <= stepCount; step++) {
    const distanceM = startM + step * GRID_STEP_M;
    while (index < withAltitude.length - 2 && withAltitude[index + 1].distanceM < distanceM) index++;
    altitudes.push(interpolateAltitude(withAltitude[index], withAltitude[index + 1], distanceM));
  }

  const smoothed = altitudes.map((_, step) => {
    const window = altitudes.slice(Math.max(0, step - SMOOTHING_RADIUS_STEPS), step + SMOOTHING_RADIUS_STEPS + 1);
    return window.reduce((sum, altitude) => sum + altitude, 0) / window.length;
  });
  const costRatios = smoothed.slice(0, -1).map((_, step) => {
    const from = Math.max(0, step - SMOOTHING_RADIUS_STEPS);
    const to = Math.min(smoothed.length - 1, step + 1 + SMOOTHING_RADIUS_STEPS);
    const grade = (smoothed[to] - smoothed[from]) / ((to - from) * GRID_STEP_M);
    return minettiCost(grade) / FLAT_COST;
  });
  return { startM, costRatios };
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

function interpolateAltitude(before: TrackPoint, after: TrackPoint, distanceM: number): number {
  if (after.distanceM === before.distanceM) return after.altitudeM!;
  const fraction = Math.min(1, Math.max(0, (distanceM - before.distanceM) / (after.distanceM - before.distanceM)));
  return before.altitudeM! + fraction * (after.altitudeM! - before.altitudeM!);
}
