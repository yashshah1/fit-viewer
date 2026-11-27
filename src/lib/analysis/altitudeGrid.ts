import type { TrackPoint } from "@/lib/track";

/**
 * Altitude is resampled by distance rather than time, so minutes spent standing at an
 * aid station don't stretch the profile.
 */
export const GRID_STEP_M = 10;
/** Barometric altitude moves in 0.2 m steps; smoothing over ±30 m stops those steps reading as 2% grades. */
export const SMOOTHING_RADIUS_STEPS = 3;

/** Shared by GAP and climb detection so both read the same terrain. */
export type AltitudeGrid = { startM: number; altitudesM: number[] };

/** Null when the track has no altitude. */
export function smoothedAltitudeGrid(track: TrackPoint[]): AltitudeGrid | null {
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

  const altitudesM = altitudes.map((_, step) => {
    const window = altitudes.slice(Math.max(0, step - SMOOTHING_RADIUS_STEPS), step + SMOOTHING_RADIUS_STEPS + 1);
    return window.reduce((sum, altitude) => sum + altitude, 0) / window.length;
  });
  return { startM, altitudesM };
}

function interpolateAltitude(before: TrackPoint, after: TrackPoint, distanceM: number): number {
  if (after.distanceM === before.distanceM) return after.altitudeM!;
  const fraction = Math.min(1, Math.max(0, (distanceM - before.distanceM) / (after.distanceM - before.distanceM)));
  return before.altitudeM! + fraction * (after.altitudeM! - before.altitudeM!);
}
