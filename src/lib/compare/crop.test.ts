import { describe, expect, it } from "vitest";
import { croppedTrack } from "@/lib/cropRace";
import { differentCourseMessage } from "./comparison";
import { cropToSharedStretch, sharedStretch } from "./crop";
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

describe("sharedStretch", () => {
  const whole = trackAlong(ROUTE);

  it("finds the stretch a shorter race covers, cropping both ends", () => {
    const range = sharedStretch(whole, trackAlong(MIDDLE))!;

    expect(range.startDistanceM).toBeCloseTo(2000, -1);
    expect(range.endDistanceM).toBeCloseTo(8000, -1);
  });

  it("crops only the start when both finish together", () => {
    const range = sharedStretch(whole, trackAlong(SECOND_HALF))!;

    expect(range.startDistanceM).toBeCloseTo(6000, -1);
    expect(range.endDistanceM).toBeCloseTo(10_000, -1);
  });

  it("leaves a cropped stretch that passes the course check", () => {
    const part = trackAlong(MIDDLE);
    const cropped = croppedTrack(whole, sharedStretch(whole, part)!);

    expect(differentCourseMessage(whole, part, "Part")).not.toBeNull();
    expect(differentCourseMessage(cropped, part, "Part")).toBeNull();
  });

  it("finds nothing for a race on another road", () => {
    expect(sharedStretch(whole, trackAlong([{ x: 2000, y: 500 }, { x: 2000, y: 5000 }]))).toBeNull();
  });

  it("finds nothing for a race with no GPS", () => {
    expect(sharedStretch(whole, [{ elapsedSec: 0, distanceM: 0 }, { elapsedSec: 60, distanceM: 200 }])).toBeNull();
  });
});

describe("cropToSharedStretch", () => {
  it("crops the comparison when it's the longer race", () => {
    const plan = cropToSharedStretch(trackAlong(MIDDLE), trackAlong(ROUTE))!;

    expect(plan.side).toBe("comparison");
    expect(plan.range.startDistanceM).toBeCloseTo(2000, -1);
  });

  it("crops the race on screen when it's the longer one", () => {
    const plan = cropToSharedStretch(trackAlong(ROUTE), trackAlong(SECOND_HALF))!;

    expect(plan.side).toBe("reference");
    expect(plan.range.startDistanceM).toBeCloseTo(6000, -1);
  });
});
