import { timeAtDistance } from "@/lib/analysis/interpolate";
import type { TrackPoint } from "@/lib/track";

export type ChartSample = {
  distanceM: number;
  elapsedSec: number;
  paceSecPerKm: number;
  altitudeM?: number;
  heartRateBpm?: number;
  powerW?: number;
};

export const CHART_STEP_M = 50;

type SensorKey = "altitudeM" | "heartRateBpm" | "powerW";
const SENSOR_KEYS: SensorKey[] = ["altitudeM", "heartRateBpm", "powerW"];

/**
 * Resamples the track onto an even distance grid so charts line up with the
 * distance axis. Pace is measured over a wider window than the grid step,
 * since second-by-second GPS pace swings too much to read.
 */
export function chartSamples(track: TrackPoint[], stepM = CHART_STEP_M, paceWindowM = 200): ChartSample[] {
  const startM = track[0].distanceM;
  const finishM = track[track.length - 1].distanceM;
  const samples: ChartSample[] = [];
  let pointIndex = 0;

  for (let distanceM = startM; distanceM <= finishM; distanceM += stepM) {
    const paceFromM = Math.max(startM, distanceM - paceWindowM / 2);
    const paceToM = Math.min(finishM, distanceM + paceWindowM / 2);
    const paceSecPerKm =
      (timeAtDistance(track, paceToM) - timeAtDistance(track, paceFromM)) / ((paceToM - paceFromM) / 1000);

    const bucketEndM = distanceM + stepM / 2;
    const bucket: TrackPoint[] = [];
    while (pointIndex < track.length && track[pointIndex].distanceM < bucketEndM) {
      if (track[pointIndex].distanceM >= distanceM - stepM / 2) bucket.push(track[pointIndex]);
      pointIndex++;
    }
    // Sparse GPX tracks can leave a step with no points; borrow the next point's readings.
    const readings = bucket.length > 0 ? bucket : track.slice(pointIndex, pointIndex + 1);

    const sample: ChartSample = { distanceM, elapsedSec: timeAtDistance(track, distanceM), paceSecPerKm };
    for (const key of SENSOR_KEYS) sample[key] = mean(readings.map((point) => point[key]));
    samples.push(sample);
  }
  return samples;
}

function mean(values: (number | undefined)[]): number | undefined {
  const present = values.filter((value): value is number => value != null);
  return present.length === 0 ? undefined : present.reduce((sum, value) => sum + value, 0) / present.length;
}

const SMOOTHED_KEYS = ["paceSecPerKm", ...SENSOR_KEYS] as const;

/**
 * Replaces each value with the mean of the `radius` samples on either side of it.
 * Samples are evenly spaced in distance, so averaging pace this way still gives
 * true time-over-distance pace for the window.
 */
export function smoothSamples(samples: ChartSample[], radius: number): ChartSample[] {
  return samples.map((sample, index) => {
    const neighbours = samples.slice(Math.max(0, index - radius), index + radius + 1);
    const smoothed: ChartSample = { ...sample };
    for (const key of SMOOTHED_KEYS) {
      if (sample[key] == null) continue;
      smoothed[key] = mean(neighbours.map((neighbour) => neighbour[key]))!;
    }
    return smoothed;
  });
}

/** Values part-way from `from` to `to`; both must sit on the same distance grid. */
export function blendSamples(from: ChartSample[], to: ChartSample[], fraction: number): ChartSample[] {
  return to.map((target, index) => {
    const start = from[index];
    const blended: ChartSample = { ...target };
    for (const key of SMOOTHED_KEYS) {
      const startValue = start[key];
      const targetValue = target[key];
      if (startValue != null && targetValue != null) blended[key] = startValue + (targetValue - startValue) * fraction;
    }
    return blended;
  });
}
