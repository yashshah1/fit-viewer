import type { Span } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import { formatDuration } from "@/lib/format";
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
  /** The first and last values of the whole race. */
  full: [number, number];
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

const CLOCK_JUMP_SEC = 30;

/** Lays the race out by distance. The pointer snaps to `points`, which must be evenly spaced along the course. */
export function distanceAxis(points: RacePoint[]): ChartAxis {
  const valueOf = (point: RacePoint) => point.distanceM;
  return {
    full: [points[0].distanceM, points[points.length - 1].distanceM],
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

/** Lays a beer mile out along the race clock, since a beer takes time but covers no distance. `legs` are its beers and laps. */
export function beerMileAxis(legs: Span[]): ChartAxis {
  return {
    full: [legs[0].startSec, legs[legs.length - 1].endSec],
    valueOf: (point) => point.elapsedSec,
    spanOf: (span) => [span.startSec, span.endSec],
    rangeOf: (range) => [timeAtBarDistance(legs, range.startDistanceM, "start"), timeAtBarDistance(legs, range.endDistanceM, "end")],
    pointAt: (elapsedSec) => ({ distanceM: distanceAtBarTime(legs, elapsedSec), elapsedSec }),
    ticks: (from, to, targetCount) => durationTicks(from, to, targetCount).map((tick) => ({ value: tick, label: formatDuration(tick) })),
    jump: () => CLOCK_JUMP_SEC,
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
