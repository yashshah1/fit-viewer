import { describe, expect, it } from "vitest";
import { axisView, beerMileAxis, distanceAxis } from "./chartAxis";

describe("distanceAxis", () => {
  // Every 50 m at 4:00 /km.
  const points = Array.from({ length: 41 }, (_, index) => ({ distanceM: index * 50, elapsedSec: index * 12 }));
  const axis = distanceAxis(points);

  it("places points, rows and stretches by distance", () => {
    expect(axis.full).toEqual([0, 2000]);
    expect(axis.valueOf({ distanceM: 750, elapsedSec: 180 })).toBe(750);
    expect(axis.spanOf({ startDistanceM: 100, endDistanceM: 300, startSec: 24, endSec: 72 })).toEqual([100, 300]);
    expect(axis.rangeOf({ startDistanceM: 100, endDistanceM: 300 })).toEqual([100, 300]);
  });

  it("snaps the pointer to the nearest point, and to the ends beyond them", () => {
    expect(axis.pointAt(770)).toEqual({ distanceM: 750, elapsedSec: 180 });
    expect(axis.pointAt(5000)).toEqual({ distanceM: 2000, elapsedSec: 480 });
  });

  it("ticks and jumps in whole kilometres or miles", () => {
    expect(axis.ticks(0, 2000, 2, "km")).toEqual([
      { value: 0, label: "0 km" },
      { value: 1000, label: "1 km" },
      { value: 2000, label: "2 km" },
    ]);
    expect(axis.jump("mi")).toBeCloseTo(1609.344, 6);
  });
});

describe("beerMileAxis", () => {
  // Lap 1, a 30 s beer drunk at 400 m, then lap 2.
  const axis = beerMileAxis([
    { startDistanceM: 0, endDistanceM: 400, startSec: 0, endSec: 100 },
    { startDistanceM: 400, endDistanceM: 400, startSec: 100, endSec: 130 },
    { startDistanceM: 400, endDistanceM: 800, startSec: 130, endSec: 230 },
  ]);

  it("gives a beer the width of the time it took", () => {
    expect(axis.full).toEqual([0, 230]);
    expect(axis.spanOf({ startDistanceM: 400, endDistanceM: 400, startSec: 100, endSec: 130 })).toEqual([100, 130]);
  });

  it("keeps the moment of the pointer through a beer, where every moment shares one distance", () => {
    expect(axis.pointAt(110)).toEqual({ distanceM: 400, elapsedSec: 110 });
    expect(axis.pointAt(120)).toEqual({ distanceM: 400, elapsedSec: 120 });
  });

  it("labels ticks as clock times", () => {
    expect(axis.ticks(0, 230, 4, "km")).toEqual([
      { value: 0, label: "0:00" },
      { value: 60, label: "1:00" },
      { value: 120, label: "2:00" },
      { value: 180, label: "3:00" },
    ]);
  });
});

describe("axisView", () => {
  const axis = beerMileAxis([
    { startDistanceM: 0, endDistanceM: 400, startSec: 0, endSec: 100 },
    { startDistanceM: 400, endDistanceM: 400, startSec: 100, endSec: 130 },
  ]);

  it("shows the zoomed stretch, or the whole race when not zoomed", () => {
    expect(axisView(axis, { startDistanceM: 100, endDistanceM: 200 })).toEqual([25, 50]);
    expect(axisView(axis, null)).toEqual([0, 130]);
  });

  it("falls back to the whole race for a stretch with no width", () => {
    expect(axisView(axis, { startDistanceM: 400, endDistanceM: 400 })).toEqual([0, 130]);
  });
});
