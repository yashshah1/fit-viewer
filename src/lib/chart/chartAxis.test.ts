import { describe, expect, it } from "vitest";
import { trackFromPace, trackFromStretches } from "@/lib/analysis/testTracks";
import type { TrackPoint } from "@/lib/track";
import { axisView, beerMileAxis, distanceAxis, raceClockAxis } from "./chartAxis";
import { clockSamples, raceClockTimes } from "./chartSamples";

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

describe("raceClockAxis", () => {
  const axisFor = (track: TrackPoint[]) => raceClockAxis(track, clockSamples(track, raceClockTimes(track)));

  it("counts from the start of the race, not from when the watch was started", () => {
    const track = trackFromPace(2000, () => 300).map((point) => ({ ...point, elapsedSec: point.elapsedSec + 45 }));
    const axis = axisFor(track);

    expect(axis.full).toEqual([45, 645]);
    expect(axis.ticks(45, 645, 2, "km")).toEqual([
      { value: 45, label: "0:00" },
      { value: 345, label: "5:00" },
      { value: 645, label: "10:00" },
    ]);
  });

  it("runs on past this race's finish when the points do", () => {
    const track = trackFromPace(1000, () => 300);
    const axis = raceClockAxis(track, clockSamples(track, raceClockTimes(track, 390)));

    expect(axis.finish).toBe(300);
    expect(axis.full).toEqual([0, 390]);
    expect(axis.pointAt(390)).toMatchObject({ distanceM: 1000, elapsedSec: 390 });
    // A stretch of course still ends at the finish.
    expect(axis.rangeOf({ startDistanceM: 500, endDistanceM: 1000 })).toEqual([150, 300]);
  });

  it("tells apart the moments of a stop", () => {
    // 1 km at 4 m/s, five minutes at an aid station, then another 1 km.
    // 800 s over 40 steps of 50 m puts a sample every 20 s.
    const axis = axisFor(trackFromStretches([[250, 4], [300, 0], [250, 4]]));

    expect(axis.pointAt(300)).toMatchObject({ distanceM: 1000, elapsedSec: 300 });
    expect(axis.pointAt(507)).toMatchObject({ distanceM: 1000, elapsedSec: 500 });
    expect(axis.rangeOf({ startDistanceM: 500, endDistanceM: 1200 })).toEqual([125, 600]);
  });

  it("jumps further in a race of more than an hour", () => {
    expect(axisFor(trackFromPace(5000, () => 300)).jump("km")).toBe(30);
    expect(axisFor(trackFromPace(20_000, () => 300)).jump("km")).toBe(300);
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
