import { describe, expect, it } from "vitest";
import { buildComparison, comparisonTimeForSpan, differentCourseMessage } from "./comparison";
import { isReversedCourse, reversedTrack } from "./reverse";
import { trackAlong, type RoutePoint } from "./testRoutes";

/** An L-shaped 10 km course: 6 km east, then 4 km north. */
const OUT: RoutePoint[] = [
  { x: 0, y: 0 },
  { x: 6000, y: 0 },
  { x: 6000, y: 4000 },
];
const BACK = OUT.toReversed();
const names = { name: "Other", label: "Other", referenceLabel: "This" };

describe("reversedTrack", () => {
  it("plays the race backwards, counting distance and time back from the finish", () => {
    const track = [
      { elapsedSec: 10, distanceM: 5, heartRateBpm: 120 },
      { elapsedSec: 70, distanceM: 205, heartRateBpm: 150 },
      { elapsedSec: 110, distanceM: 305, heartRateBpm: 170 },
    ];

    expect(reversedTrack(track)).toEqual([
      { elapsedSec: 10, distanceM: 5, heartRateBpm: 170 },
      { elapsedSec: 50, distanceM: 105, heartRateBpm: 150 },
      { elapsedSec: 110, distanceM: 305, heartRateBpm: 120 },
    ]);
  });

  it("leaves an empty track alone", () => {
    expect(reversedTrack([])).toEqual([]);
  });
});

describe("isReversedCourse", () => {
  it("recognises the same course run the other way", () => {
    const reference = trackAlong(OUT);
    const other = trackAlong(BACK);

    expect(differentCourseMessage(reference, other, "Other")).not.toBeNull();
    expect(isReversedCourse(reference, other)).toBe(true);
  });

  it("doesn't call a same-direction run or a different course reversed", () => {
    const reference = trackAlong(OUT);

    expect(isReversedCourse(reference, trackAlong(OUT))).toBe(false);
    expect(isReversedCourse(reference, trackAlong([{ x: 6000, y: 4000 }, { x: 6000, y: 10_000 }]))).toBe(false);
  });
});

describe("comparing a reversed race", () => {
  // The reference runs 4:00/km throughout. The reversed race runs its first 4 km (the reference's
  // last 4 km, northern leg) at 5:00/km and the rest at 4:00/km.
  const reference = trackAlong(OUT, { secPerKm: 240 });
  const backwards = trackAlong(BACK, { secPerKm: 240 }).map((point) => ({
    ...point,
    elapsedSec: point.distanceM <= 4000 ? point.distanceM * 0.3 : 1200 + (point.distanceM - 4000) * 0.24,
  }));
  const comparison = buildComparison(reference, reversedTrack(backwards), names);

  it("lines the race up by GPS position on the shared road", () => {
    expect(comparison.alignment).toBe("course");
  });

  it("times each stretch of road as that runner ran it", () => {
    // The eastern leg: 6 km at 4:00/km either way.
    expect(comparisonTimeForSpan(comparison, 0, 6000)).toBeCloseTo(1440, -1);
    // The northern leg, which the reversed race ran first at 5:00/km.
    expect(comparisonTimeForSpan(comparison, 6000, 10_000)).toBeCloseTo(1200, -1);
  });

  it("ends the gap at the difference in finish times", () => {
    // 2640 s against 2400 s.
    expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(240, -1);
  });
});
