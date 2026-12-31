import { describe, expect, it } from "vitest";
import { trackFromPace, trackFromStretches } from "@/lib/analysis/testTracks";
import { clockSamples, raceClockTimes } from "@/lib/chart/chartSamples";
import type { TrackPoint } from "@/lib/track";
import { buildComparison, buildSharedStretchComparison } from "./comparison";
import { comparisonCursorPosition, comparisonDistanceAtTime, comparisonDistanceDuring, lastFinishSec, sameTimeComparison, sameTimeNote } from "./sameTime";
import { toLatLon, trackAlong } from "./testRoutes";

const NAMES = { name: "Other", label: "Other", referenceLabel: "This" };

function sameTime(reference: TrackPoint[], other: TrackPoint[]) {
  const comparison = buildComparison(reference, other, NAMES);
  const { gaps, samples } = sameTimeComparison(comparison, clockSamples(reference, raceClockTimes(reference)));
  const gapAt = (elapsedSec: number) => gaps.find((gap) => gap.elapsedSec === elapsedSec);
  return { comparison, gaps, samples, gapAt };
}

const startedLate = (track: TrackPoint[], sec: number) => track.map((point) => ({ ...point, elapsedSec: point.elapsedSec + sec }));

describe("sameTimeComparison", () => {
  // Samples fall every 15 s.
  const reference = trackFromPace(5000, () => 300);

  it("measures how far apart the runners were at the same race time", () => {
    const { gapAt } = sameTime(reference, trackFromPace(5000, () => 320));

    // After 10 minutes: 2000 m against 1875 m.
    expect(gapAt(600)!.positionM).toBeCloseTo(1875, 6);
    expect(gapAt(600)!.aheadM).toBeCloseTo(125, 6);
  });

  it("counts each race from its own start, whenever its watch was started", () => {
    const { gapAt, samples } = sameTime(startedLate(reference, 30), startedLate(trackFromPace(5000, () => 320), 100));

    expect(gapAt(630)!.aheadM).toBeCloseTo(125, 6);
    // The other race's readings come back on this race's clock.
    expect(samples[0].elapsedSec).toBe(30);
  });

  it("keeps a runner at the finish once they get there, but ends their readings", () => {
    const { gapAt, samples } = sameTime(reference, trackFromPace(5000, () => 270));

    // The other finishes in 1350 s, when this runner has 500 m left.
    expect(gapAt(1350)!.aheadM).toBeCloseTo(-500, 6);
    expect(gapAt(1500)!.aheadM).toBeCloseTo(0, 6);
    expect(samples.at(-1)!.elapsedSec).toBe(1350);
  });

  it("lets the gap move while one runner stands still", () => {
    // Both at 4 m/s, but this runner stops for five minutes after 1 km.
    const { gaps } = sameTime(trackFromStretches([[250, 4], [300, 0], [750, 4]]), trackFromStretches([[1000, 4]]));
    const during = gaps.filter((gap) => gap.elapsedSec > 260 && gap.elapsedSec < 540).map((gap) => gap.aheadM);

    expect(during[0]).toBeGreaterThan(during.at(-1)!);
    expect(during.at(-1)!).toBeLessThan(-1000);
  });

  it("leaves out the time the other runner spent off this route", () => {
    const route = trackAlong([
      { x: 0, y: 0 },
      { x: 10_000, y: 0 },
    ]);
    // Leaves at 4.5 km, loops 300 m north, and rejoins at 5.5 km, 1.6 km of running later.
    const detoured = trackAlong([
      { x: 0, y: 0 },
      { x: 4500, y: 0 },
      { x: 4500, y: 300 },
      { x: 5500, y: 300 },
      { x: 5500, y: 0 },
      { x: 10_000, y: 0 },
    ]);
    const { comparison, gapAt } = sameTime(route, detoured);

    expect(comparison.alignment).toBe("course");
    expect(gapAt(960)!.aheadM).toBeCloseTo(0, 0);
    // 5.3 km into its own run it's at the far end of the loop; at 7 km it's back, 600 m behind.
    expect(gapAt(1272)).toBeUndefined();
    expect(gapAt(1680)!.aheadM).toBeCloseTo(600, 0);
  });

  it("has nothing to compare when the other race never touched this route", () => {
    const comparison = { ...buildComparison(reference, reference, NAMES), aligned: [] };

    expect(sameTimeComparison(comparison, clockSamples(reference, raceClockTimes(reference)))).toEqual({ gaps: [], samples: [] });
  });
});

describe("lastFinishSec", () => {
  const reference = startedLate(trackFromPace(5000, () => 300), 30);
  const against = (other: TrackPoint[]) => buildComparison(reference, other, NAMES);

  it("waits for the slowest runner, on this race's clock", () => {
    const faster = against(trackFromPace(5000, () => 270));
    // 1600 s from a watch started 100 s before its race, against this one's 30 s.
    const slower = against(startedLate(trackFromPace(5000, () => 320), 100));

    expect(lastFinishSec(reference, [faster, slower])).toBeCloseTo(1630, 6);
    expect(lastFinishSec(reference, [faster])).toBe(1530);
  });

  it("doesn't wait for a race of another length", () => {
    expect(lastFinishSec(reference, [against(trackFromPace(20_000, () => 300))])).toBe(1530);
  });
});

describe("a shared stretch", () => {
  // This race runs 2 km before joining the other's road; the other runs 1 km first, on a different one.
  const reference = trackAlong([{ x: 0, y: -2000 }, { x: 0, y: 0 }, { x: 4000, y: 0 }]);
  const other = trackAlong([{ x: 0, y: 1000 }, { x: 0, y: 0 }, { x: 4000, y: 0 }], { secPerKm: 300 });
  const comparison = buildSharedStretchComparison(
    reference,
    other,
    { reference: { startDistanceM: 2000, endDistanceM: 6000 }, comparison: { startDistanceM: 1000, endDistanceM: 5000 } },
    NAMES,
  );

  it("counts both clocks from where the routes met", () => {
    // Ten minutes after joining the road: 2500 m along it against 2000 m.
    expect(comparisonDistanceAtTime(comparison, 480 + 600)).toBeCloseTo(3000, 0);
    const { gaps } = sameTimeComparison(comparison, clockSamples(reference, [480, 1080]));
    expect(gaps.map((gap) => gap.aheadM)[1]).toBeCloseTo(500, 0);
    expect(sameTimeNote(comparison)).toContain("since the routes met");
  });
});

describe("comparisonDistanceDuring", () => {
  const comparison = buildComparison(trackFromPace(5000, () => 300), trackFromPace(5000, () => 270), NAMES);

  it("measures how far the other runner got over the same minutes", () => {
    expect(comparisonDistanceDuring(comparison, 270, 540)).toBeCloseTo(1000, 6);
  });

  it("says nothing about minutes after they had finished", () => {
    expect(comparisonDistanceDuring(comparison, 1200, 1500)).toBeNull();
  });
});

describe("comparisonDistanceAtTime", () => {
  it("reads the other race's own track, stopping at its finish", () => {
    // A long-measuring watch: 5200 m for the same course.
    const comparison = buildComparison(trackFromPace(5000, () => 300), trackFromPace(5200, () => 260), NAMES);

    expect(comparisonDistanceAtTime(comparison, 260)).toBeCloseTo(1000, 6);
    expect(comparisonDistanceAtTime(comparison, 1500)).toBe(5200);
  });
});

describe("comparisonCursorPosition", () => {
  const road = [{ x: 0, y: 0 }, { x: 5000, y: 0 }];
  // 1 km into this race, after 4 minutes, the slower runner was at 800 m.
  const cursor = { distanceM: 1000, elapsedSec: 240 };
  const slower = trackAlong(road, { secPerKm: 300 });

  it("puts the other runner where they were at that time", () => {
    const [lat, lon] = comparisonCursorPosition(buildComparison(trackAlong(road), slower, NAMES), cursor, "time")!;

    expect(lat).toBeCloseTo(toLatLon({ x: 800, y: 0 }).lat, 6);
    expect(lon).toBeCloseTo(toLatLon({ x: 800, y: 0 }).lon, 6);
  });

  it("needs no second dot at the same place on the same course", () => {
    expect(comparisonCursorPosition(buildComparison(trackAlong(road), slower, NAMES), cursor, "place")).toBeNull();
  });

  it("marks the matching place on another course", () => {
    const elsewhere = trackAlong([{ x: 0, y: 9000 }, { x: 5000, y: 9000 }]);
    const [lat] = comparisonCursorPosition(buildComparison(trackAlong(road), elsewhere, NAMES), cursor, "place")!;

    expect(lat).toBeCloseTo(toLatLon({ x: 1000, y: 9000 }).lat, 6);
  });
});
