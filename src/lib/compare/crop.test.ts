import { describe, expect, it } from "vitest";
import { croppedTrack } from "@/lib/cropRace";
import { isSameCourseBothWays } from "./projectOntoCourse";
import { cropToSharedStretch, rangeByTime, sharedStretches } from "./crop";
import { trackAlong, type RoutePoint } from "./testRoutes";

/** A 10 km route: 4 km east, 3 km north, 3 km west. */
const ROUTE: RoutePoint[] = [
  { x: 0, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
  { x: 1000, y: 3000 },
];
/** The same road from 2 km to 8 km. */
const MIDDLE: RoutePoint[] = [
  { x: 2000, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
  { x: 3000, y: 3000 },
];
/** The same road from 6 km to the finish. */
const SECOND_HALF: RoutePoint[] = [
  { x: 4000, y: 2000 },
  { x: 4000, y: 3000 },
  { x: 1000, y: 3000 },
];
/** 3 km down its own trail from the south, joining ROUTE at 4 km and following it to the finish. */
const OTHER_TRAIL_IN: RoutePoint[] = [
  { x: 4000, y: -3000 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
  { x: 1000, y: 3000 },
];

const near = (actualM: number | undefined, expectedM: number) => expect(actualM).toBeCloseTo(expectedM, -2);

describe("cropToSharedStretch", () => {
  it("crops the race on screen when the comparison runs along part of it, at both ends", () => {
    const plan = cropToSharedStretch(trackAlong(ROUTE), trackAlong(MIDDLE))!;

    near(plan.reference?.startDistanceM, 2000);
    near(plan.reference?.endDistanceM, 8000);
    expect(plan.comparison).toBeNull();
  });

  it("crops only the start when both finish together", () => {
    const plan = cropToSharedStretch(trackAlong(ROUTE), trackAlong(SECOND_HALF))!;

    near(plan.reference?.startDistanceM, 6000);
    near(plan.reference?.endDistanceM, 10_000);
    expect(plan.comparison).toBeNull();
  });

  it("crops the comparison when it's the longer race", () => {
    const plan = cropToSharedStretch(trackAlong(MIDDLE), trackAlong(ROUTE))!;

    expect(plan.reference).toBeNull();
    near(plan.comparison?.startDistanceM, 2000);
    near(plan.comparison?.endDistanceM, 8000);
  });

  it("crops both when they start on different trails and join up", () => {
    const reference = trackAlong(ROUTE);
    const comparison = trackAlong(OTHER_TRAIL_IN);
    const plan = cropToSharedStretch(reference, comparison)!;

    // ROUTE joins the shared road 4 km in, OTHER_TRAIL_IN after its own 3 km.
    near(plan.reference?.startDistanceM, 4000);
    near(plan.comparison?.startDistanceM, 3000);
    near(plan.shared.reference.startDistanceM, 4000);
    near(plan.shared.comparison.endDistanceM, 9000);
    expect(isSameCourseBothWays(reference, comparison)).toBe(false);
    expect(isSameCourseBothWays(croppedTrack(reference, plan.reference!), croppedTrack(comparison, plan.comparison!))).toBe(true);
  });

  it("leaves a stretch that passes the course check", () => {
    const whole = trackAlong(ROUTE);
    const part = trackAlong(MIDDLE);
    const plan = cropToSharedStretch(whole, part)!;

    expect(isSameCourseBothWays(whole, part)).toBe(false);
    expect(isSameCourseBothWays(croppedTrack(whole, plan.reference!), part)).toBe(true);
  });

  it("keeps a stretch whole across a side trip one race made", () => {
    // 400 m out and back on a spur at 5 km, then on along the route: long enough to break the stretch in two.
    const withSpur = trackAlong([
      { x: 2000, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 1000 },
      { x: 4400, y: 1000 },
      { x: 4000, y: 1000 },
      { x: 4000, y: 3000 },
      { x: 3000, y: 3000 },
    ]);
    const plan = cropToSharedStretch(trackAlong(ROUTE), withSpur)!;

    near(plan.reference?.startDistanceM, 2000);
    near(plan.reference?.endDistanceM, 8000);
  });

  it("doesn't offer a crop when they share too little of the route", () => {
    // Shares only ROUTE's last 1 km of 10.
    const brushesPast = trackAlong([
      { x: 2000, y: -4000 },
      { x: 2000, y: 3000 },
      { x: 1000, y: 3000 },
    ]);

    expect(cropToSharedStretch(trackAlong(ROUTE), brushesPast)).toBeNull();
  });

  it("doesn't offer a crop for a race on another road, or one without GPS", () => {
    const reference = trackAlong(ROUTE);

    expect(cropToSharedStretch(reference, trackAlong([{ x: 2000, y: 500 }, { x: 2000, y: 5000 }]))).toBeNull();
    expect(cropToSharedStretch(reference, [{ elapsedSec: 0, distanceM: 0 }, { elapsedSec: 60, distanceM: 200 }])).toBeNull();
  });
});

describe("sharedStretches", () => {
  it("doesn't count a stretch run the other way as shared", () => {
    expect(sharedStretches(trackAlong(ROUTE), trackAlong(ROUTE.toReversed())).every((s) => s.comparison.endDistanceM - s.comparison.startDistanceM < 200)).toBe(true);
  });
});

describe("rangeByTime", () => {
  it("finds the same stretch on a remeasured version of the track", () => {
    const watch = trackAlong(ROUTE);
    const scaled = watch.map((point) => ({ ...point, distanceM: point.distanceM * 1.05 }));
    const range = rangeByTime(watch, { startDistanceM: 2000, endDistanceM: 8000 }, scaled);

    expect(range.startDistanceM).toBeCloseTo(2100, 6);
    expect(range.endDistanceM).toBeCloseTo(8400, 6);
  });
});
