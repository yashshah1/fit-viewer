import { timeAtDistance } from "@/lib/analysis/interpolate";
import type { Span } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import { formatDuration } from "@/lib/format";
import type { TrackPoint } from "@/lib/track";
import { METRES_PER_UNIT, type Units } from "@/lib/units";
import { distanceAtBarTime, timeAtBarDistance } from "./barTimeline";
import { durationTicks, niceTicks } from "./scale";

/** A moment of a race: how far the runner had got, and what the clock read. */
export type RacePoint = { distanceM: number; elapsedSec: number };

export type AxisTick = { value: number; label: string };

/**
 * What the chart is laid out along. Its values are metres of course on a distance axis and seconds of
 * race clock on a clock axis; the chart turns values into pixels without needing to know which it has.
 */
export type ChartAxis = {
  /** The first and last values of the whole chart. */
  full: [number, number];
  /** Where this race finished. The chart runs on past it by race clock when someone being compared finished later. */
  finish: number;
  valueOf: (point: RacePoint) => number;
  /** Where a table row starts and ends. */
  spanOf: (span: Span) => [number, number];
  /** Where a stretch of course starts and ends. */
  rangeOf: (range: DistanceRange) => [number, number];
  /** The moment of the race at a value, for reading the pointer. */
  pointAt: (value: number) => RacePoint;
  ticks: (from: number, to: number, targetCount: number, units: Units) => AxisTick[];
  /** How far Shift and an arrow key move the cursor. */
  jump: (units: Units) => number;
};

const SHORT_RACE_JUMP_SEC = 30;
const LONG_RACE_JUMP_SEC = 300;
const LONG_RACE_SEC = 3600;

/** Lays the race out by distance. The pointer snaps to `points`, which must be evenly spaced along the course. */
export function distanceAxis(points: RacePoint[]): ChartAxis {
  const valueOf = (point: RacePoint) => point.distanceM;
  return {
    full: [points[0].distanceM, points[points.length - 1].distanceM],
    finish: points[points.length - 1].distanceM,
    valueOf,
    spanOf: (span) => [span.startDistanceM, span.endDistanceM],
    rangeOf: (range) => [range.startDistanceM, range.endDistanceM],
    pointAt: (value) => nearestOnGrid(points, value, valueOf),
    ticks: (from, to, targetCount, units) =>
      niceTicks(from / METRES_PER_UNIT[units], to / METRES_PER_UNIT[units], targetCount).map((tick) => ({
        value: tick * METRES_PER_UNIT[units],
        label: `${tick} ${units}`,
      })),
    jump: (units) => METRES_PER_UNIT[units],
  };
}

/**
 * Lays a race out along its clock, which reads zero at the start of `track` even if the watch was started earlier.
 * The pointer snaps to `points`, which must be evenly spaced in time.
 */
export function raceClockAxis(track: TrackPoint[], points: RacePoint[]): ChartAxis {
  const startSec = track[0].elapsedSec;
  const finishSec = track[track.length - 1].elapsedSec;
  return clockAxis({
    full: [startSec, Math.max(finishSec, points[points.length - 1].elapsedSec)],
    finish: finishSec,
    rangeOf: (range) => [timeAtDistance(track, range.startDistanceM), timeAtDistance(track, range.endDistanceM)],
    pointAt: (elapsedSec) => nearestOnGrid(points, elapsedSec, (point) => point.elapsedSec),
    jumpSec: finishSec - startSec > LONG_RACE_SEC ? LONG_RACE_JUMP_SEC : SHORT_RACE_JUMP_SEC,
  });
}

/**
 * Lays a beer mile out along the race clock, since a beer takes time but covers no distance. `legs` are its beers
 * and laps; `untilSec` carries on to a later finisher.
 */
export function beerMileAxis(legs: Span[], untilSec = 0): ChartAxis {
  const finishSec = legs[legs.length - 1].endSec;
  return clockAxis({
    full: [legs[0].startSec, Math.max(finishSec, untilSec)],
    finish: finishSec,
    rangeOf: (range) => [timeAtBarDistance(legs, range.startDistanceM, "start"), timeAtBarDistance(legs, range.endDistanceM, "end")],
    pointAt: (elapsedSec) => ({ distanceM: distanceAtBarTime(legs, elapsedSec), elapsedSec }),
    jumpSec: SHORT_RACE_JUMP_SEC,
  });
}

function clockAxis({
  full,
  finish,
  rangeOf,
  pointAt,
  jumpSec,
}: Pick<ChartAxis, "full" | "finish" | "rangeOf" | "pointAt"> & { jumpSec: number }): ChartAxis {
  const [startSec] = full;
  return {
    full,
    finish,
    valueOf: (point) => point.elapsedSec,
    spanOf: (span) => [span.startSec, span.endSec],
    rangeOf,
    pointAt,
    ticks: (from, to, targetCount) =>
      durationTicks(from - startSec, to - startSec, targetCount).map((tick) => ({ value: startSec + tick, label: formatDuration(tick) })),
    jump: () => jumpSec,
  };
}

/** The values in view: the zoomed stretch, or the whole race when not zoomed or the stretch has no width on this axis. */
export function axisView(axis: ChartAxis, zoomRange: DistanceRange | null): [number, number] {
  if (!zoomRange) return axis.full;
  const [from, to] = axis.rangeOf(zoomRange);
  return to > from ? [from, to] : axis.full;
}

/** The point nearest `value`, among points evenly spaced by `valueOf`. */
export function nearestOnGrid<Point>(points: Point[], value: number, valueOf: (point: Point) => number): Point {
  const index = Math.round((value - valueOf(points[0])) / gridStep(points, valueOf));
  return points[Math.min(points.length - 1, Math.max(0, index))];
}

export function gridStep<Point>(points: Point[], valueOf: (point: Point) => number): number {
  return points.length > 1 ? valueOf(points[1]) - valueOf(points[0]) : 1;
}
