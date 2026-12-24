import { distanceAtTime, timeAtDistance } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import { mean } from "@/lib/mean";
import type { TrackPoint } from "@/lib/track";

export type ChartSample = {
  distanceM: number;
  elapsedSec: number;
  /** Missing while standing still to drink a beer, when pace means nothing. */
  paceSecPerKm?: number;
  altitudeM?: number;
  heartRateBpm?: number;
  powerW?: number;
  stepLengthM?: number;
  groundContactMs?: number;
};

export const CHART_STEP_M = 50;
export const BEER_MILE_STEP_SEC = 2;
/** About 200 m at beer mile pace, the same stretch road pace is measured over. */
const BEER_MILE_PACE_WINDOW_SEC = 50;

type SensorKey = "altitudeM" | "heartRateBpm" | "powerW" | "stepLengthM" | "groundContactMs";
const SENSOR_KEYS: SensorKey[] = ["altitudeM", "heartRateBpm", "powerW", "stepLengthM", "groundContactMs"];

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

/**
 * Resamples a beer mile onto an even time grid, since a beer takes time but covers no distance and
 * a distance grid would skip it, losing the heart rate while drinking. Pace is measured within each
 * lap only, so the beers either side don't slow it.
 */
export function beerMileChartSamples(track: TrackPoint[], legs: Segment[], stepSec = BEER_MILE_STEP_SEC): ChartSample[] {
  const startSec = track[0].elapsedSec;
  const finishSec = track[track.length - 1].elapsedSec;
  const samples: ChartSample[] = [];
  let pointIndex = 0;

  for (let elapsedSec = startSec; elapsedSec <= finishSec; elapsedSec += stepSec) {
    const leg = legs.find((candidate) => elapsedSec >= candidate.startSec && elapsedSec <= candidate.endSec);
    const bucketEndSec = elapsedSec + stepSec / 2;
    const bucket: TrackPoint[] = [];
    while (pointIndex < track.length && track[pointIndex].elapsedSec < bucketEndSec) {
      if (track[pointIndex].elapsedSec >= elapsedSec - stepSec / 2) bucket.push(track[pointIndex]);
      pointIndex++;
    }
    // Watches that record only while moving leave gaps; borrow the next point's readings.
    const readings = bucket.length > 0 ? bucket : track.slice(pointIndex, pointIndex + 1);

    const sample: ChartSample = {
      distanceM: distanceAtTime(track, elapsedSec),
      elapsedSec,
      paceSecPerKm: leg && leg.beerMileLeg !== "beer" ? lapPaceAt(track, leg, elapsedSec) : undefined,
    };
    for (const key of SENSOR_KEYS) sample[key] = mean(readings.map((point) => point[key]));
    samples.push(sample);
  }
  return samples;
}

function lapPaceAt(track: TrackPoint[], lap: Segment, elapsedSec: number): number | undefined {
  const fromSec = Math.max(lap.startSec, elapsedSec - BEER_MILE_PACE_WINDOW_SEC / 2);
  const toSec = Math.min(lap.endSec, elapsedSec + BEER_MILE_PACE_WINDOW_SEC / 2);
  const distanceM = distanceAtTime(track, toSec) - distanceAtTime(track, fromSec);
  return distanceM > 0 ? (toSec - fromSec) / (distanceM / 1000) : undefined;
}

const SMOOTHED_KEYS = ["paceSecPerKm", ...SENSOR_KEYS] as const;

/**
 * Replaces each value with the mean of the `radius` samples on either side of it.
 * On an even distance grid, averaging pace this way still gives true time-over-distance pace for the window.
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

/** Values part-way from `from` to `to`; both must sit on the same grid. */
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
