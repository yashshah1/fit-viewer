import { distanceAtTime, timeAtDistance } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import { mean } from "@/lib/mean";
import type { TrackPoint } from "@/lib/track";

export type ChartSample = {
  distanceM: number;
  elapsedSec: number;
  /** Missing on a time grid while standing still, such as to drink a beer, when pace means nothing. */
  paceSecPerKm?: number;
  altitudeM?: number;
  heartRateBpm?: number;
  powerW?: number;
  stepLengthM?: number;
  groundContactMs?: number;
};

export const CHART_STEP_M = 50;
export const BEER_MILE_STEP_SEC = 2;
const PACE_WINDOW_STEPS = 4;
/** Watch distance advances in jumps, so a shorter window reads as standing between them. */
const MIN_STANDING_WINDOW_SEC = 10;
/** 40:00 /km, slower than a steep hike. GPS drifts at up to about 0.3 m/s while a runner stands still. */
const STANDING_SPEED_MPS = 1000 / (40 * 60);
/** About 200 m at beer mile pace, the same stretch road pace is measured over. Anything shorter shows GPS noise. */
const MIN_PACE_WINDOW_SEC = 50;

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
 * Samples a race at evenly spaced clock times, for a chart laid out by time. Pace is blank while standing,
 * when it means nothing, and leaves the standing out of the running either side.
 */
export function clockSamples(track: TrackPoint[], timesSec: number[]): ChartSample[] {
  const stepSec = timesSec.length > 1 ? timesSec[1] - timesSec[0] : 1;
  const paces = movingPaces(track, timesSec, stepSec);
  return samplesAtTimes(track, timesSec, stepSec, (_, index) => paces[index]);
}

/**
 * Clock times from start to finish, as far apart as the race took on average to cover a step of the distance grid.
 * They carry on to `untilSec` when someone being compared finished later; this race has no readings by then.
 */
export function raceClockTimes(track: TrackPoint[], untilSec?: number): number[] {
  const start = track[0];
  const finish = track[track.length - 1];
  const steps = (finish.distanceM - start.distanceM) / CHART_STEP_M;
  return evenTimes(track, Math.max(1, Math.round((finish.elapsedSec - start.elapsedSec) / steps)), untilSec);
}

/**
 * Resamples a beer mile onto an even time grid, since a beer takes time but covers no distance and
 * a distance grid would skip it, losing the heart rate while drinking. Pace is measured within each
 * lap only, so the beers either side don't slow it.
 */
export function beerMileChartSamples(track: TrackPoint[], legs: Segment[], stepSec = BEER_MILE_STEP_SEC, untilSec?: number): ChartSample[] {
  return samplesAtTimes(track, evenTimes(track, stepSec, untilSec), stepSec, (elapsedSec) => {
    const leg = legs.find((candidate) => elapsedSec >= candidate.startSec && elapsedSec <= candidate.endSec);
    return leg && leg.beerMileLeg !== "beer" ? lapPaceAt(track, leg, elapsedSec) : undefined;
  });
}

function evenTimes(track: TrackPoint[], stepSec: number, untilSec = 0): number[] {
  const startSec = track[0].elapsedSec;
  const finishSec = track[track.length - 1].elapsedSec;
  // Past this race's finish, one more step reaches the last finisher's, so the chart ends with everyone in.
  const steps = untilSec > finishSec ? Math.ceil((untilSec - startSec) / stepSec) : Math.floor((finishSec - startSec) / stepSec);
  const count = steps + 1;
  return Array.from({ length: count }, (_, index) => startSec + index * stepSec);
}

function samplesAtTimes(
  track: TrackPoint[],
  timesSec: number[],
  stepSec: number,
  paceAt: (elapsedSec: number, index: number) => number | undefined,
): ChartSample[] {
  let pointIndex = 0;
  return timesSec.map((elapsedSec, index) => {
    const bucket: TrackPoint[] = [];
    while (pointIndex < track.length && track[pointIndex].elapsedSec < elapsedSec + stepSec / 2) {
      if (track[pointIndex].elapsedSec >= elapsedSec - stepSec / 2) bucket.push(track[pointIndex]);
      pointIndex++;
    }
    // Watches that record only while moving leave gaps; borrow the next point's readings.
    const readings = bucket.length > 0 ? bucket : track.slice(pointIndex, pointIndex + 1);

    const sample: ChartSample = { distanceM: distanceAtTime(track, elapsedSec), elapsedSec, paceSecPerKm: paceAt(elapsedSec, index) };
    for (const key of SENSOR_KEYS) sample[key] = mean(readings.map((point) => point[key]));
    return sample;
  });
}

/** Pace around each time, over the steps within about 200 m of it that weren't spent standing; missing where the runner stood. */
function movingPaces(track: TrackPoint[], timesSec: number[], stepSec: number): (number | undefined)[] {
  const startSec = track[0].elapsedSec;
  const finishSec = track[track.length - 1].elapsedSec;
  const covered = (aroundSec: number, windowSec: number) => {
    const fromSec = Math.max(startSec, aroundSec - windowSec / 2);
    const toSec = Math.min(finishSec, aroundSec + windowSec / 2);
    return { sec: toSec - fromSec, distanceM: distanceAtTime(track, toSec) - distanceAtTime(track, fromSec) };
  };
  const steps = timesSec.map((elapsedSec) => {
    const nearby = covered(elapsedSec, Math.max(stepSec, MIN_STANDING_WINDOW_SEC));
    return { ...covered(elapsedSec, stepSec), isStanding: elapsedSec > finishSec || nearby.distanceM < STANDING_SPEED_MPS * nearby.sec };
  });
  const radius = Math.round(Math.max(PACE_WINDOW_STEPS, MIN_PACE_WINDOW_SEC / stepSec) / 2);
  return steps.map(({ isStanding }, index) => {
    if (isStanding) return undefined;
    const moving = steps.slice(Math.max(0, index - radius), index + radius + 1).filter((step) => !step.isStanding);
    const distanceM = moving.reduce((sum, step) => sum + step.distanceM, 0);
    return distanceM > 0 ? moving.reduce((sum, step) => sum + step.sec, 0) / (distanceM / 1000) : undefined;
  });
}

function lapPaceAt(track: TrackPoint[], lap: Segment, elapsedSec: number): number | undefined {
  const fromSec = Math.max(lap.startSec, elapsedSec - MIN_PACE_WINDOW_SEC / 2);
  const toSec = Math.min(lap.endSec, elapsedSec + MIN_PACE_WINDOW_SEC / 2);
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
