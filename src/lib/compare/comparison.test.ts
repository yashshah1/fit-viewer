import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace } from "@/lib/analysis/analyzeRace";
import { trackFromPace } from "@/lib/analysis/testTracks";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import { aheadAt, buildComparison, buildSharedStretchComparison, comparisonDistanceAt, comparisonHalvesDiffSec, comparisonPathBetween, comparisonTimeForSpan } from "./comparison";
import { toLatLon, trackAlong } from "./testRoutes";

describe("buildComparison", () => {
  // No GPS, so these can't be matched by course and are lined up by distance.
  const reference = trackFromPace(5000, () => 300);
  const other = trackFromPace(4000, (d) => (d < 2000 ? 290 : 310));

  it("falls back to watch distance when the courses can't be matched", () => {
    const comparison = buildComparison(reference, other, { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparison.alignment).toBe("distance");
    expect(comparison.delta.at(-1)!.positionM).toBe(4000);
    expect(comparison.delta.find((point) => point.positionM === 2000)!.deltaSec).toBeCloseTo(-20, 6);
    expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(0, 6);
  });

  it("stretches a different course of about the same length so both finishes line up", () => {
    // The other watch read 5200 m for the same distance, 312 s/km by its own reckoning, finishing in 1622.4 s.
    const longWatch = trackFromPace(5200, () => 312);
    const comparison = buildComparison(reference, longWatch, { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparison.alignment).toBe("stretched");
    expect(comparison.isSameCourse).toBe(false);
    expect(comparison.aligned.at(-1)!.distanceM).toBeCloseTo(5000, 6);
    expect(comparison.track.at(-1)!.distanceM).toBe(5200);
    expect(comparison.delta.at(-1)!.positionM).toBe(5000);
    expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(1622.4 - 1500, 6);
  });

  it("stretches the other finish onto exactly the reference's, so a row ending at the finish is timed", () => {
    // From BMO 2023 against Chicago 2026, each measured along its own course: scaling by 42195 / 42153.6… rounded to 42194.99999999999.
    const marathon = [
      { elapsedSec: 0, distanceM: 0 },
      { elapsedSec: 11446, distanceM: 42195 },
    ];
    const otherMarathon = [
      { elapsedSec: 0, distanceM: 0 },
      { elapsedSec: 12158, distanceM: 42153.60930548376 },
    ];
    const comparison = buildComparison(marathon, otherMarathon, { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparison.alignment).toBe("stretched");
    expect(comparison.aligned.at(-1)!.distanceM).toBe(42195);
    expect(comparisonTimeForSpan(comparison, 21097.5, 42195)).toBeCloseTo(6079, 6);
  });

  it("times any stretch the other race covered", () => {
    const comparison = buildComparison(reference, other, { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparisonTimeForSpan(comparison, 0, 1000)).toBeCloseTo(290, 6);
    expect(comparisonTimeForSpan(comparison, 3000, 4500)).toBeNull();
  });
});

describe("comparisonDistanceAt", () => {
  it("finds where on its own track the other race was, by when it reached that point", () => {
    const reference = trackFromPace(5000, () => 300);
    const longWatch = trackFromPace(5200, () => 312);
    const comparison = buildComparison(reference, longWatch, { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparisonDistanceAt(comparison, 2500)).toBeCloseTo(2600, 6);
    expect(comparisonDistanceAt(comparison, 5100)).toBeNull();
  });
});

describe("comparisonHalvesDiffSec", () => {
  const reference = trackFromPace(4000, () => 300);
  const halves = { first: { startDistanceM: 0, endDistanceM: 2000 }, second: { startDistanceM: 2000, endDistanceM: 4000 } };

  it("times the other race over the reference's two halves", () => {
    const fadingLate = trackFromPace(4000, (d) => (d < 2000 ? 290 : 310));
    const comparison = buildComparison(reference, fadingLate, { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparisonHalvesDiffSec(comparison, halves.first, halves.second)).toBeCloseTo(40, 6);
  });

  it("has nothing to say when the other race stopped before the second half ended", () => {
    const comparison = buildComparison(reference, trackFromPace(3000, () => 300), { name: "Other", label: "Other", referenceLabel: "This" });

    expect(comparisonHalvesDiffSec(comparison, halves.first, halves.second)).toBeNull();
  });
});

describe("aheadAt", () => {
  it("gives the running gap from the start, positive where the reference leads", () => {
    const reference = trackFromPace(5000, () => 300);
    const other = trackFromPace(5000, (d) => (d < 2000 ? 290 : 310));
    const comparison = buildComparison(reference, other, { name: "Other", label: "Other", referenceLabel: "This" });

    // At 2000 m the other race is 20 s up; by 4000 m it has given those back.
    expect(aheadAt(comparison, 2000, 600)).toBeCloseTo(-20, 6);
    expect(aheadAt(comparison, 4000, 1200)).toBeCloseTo(0, 6);
  });
});

describe("comparisonPathBetween", () => {
  it("follows the other race's detour instead of cutting straight across it", () => {
    const reference = trackAlong([
      { x: 0, y: 0 },
      { x: 10_000, y: 0 },
    ]);
    // Leaves the course at 4.5 km, loops 300 m north, and rejoins at 5.5 km: short enough to stay the same course.
    const detoured = trackAlong([
      { x: 0, y: 0 },
      { x: 4500, y: 0 },
      { x: 4500, y: 300 },
      { x: 5500, y: 300 },
      { x: 5500, y: 0 },
      { x: 10_000, y: 0 },
    ]);
    const comparison = buildComparison(reference, detoured, { name: "Detour", label: "Detour", referenceLabel: "This" });

    const path = comparisonPathBetween(comparison, 4000, 6000);

    expect(comparison.alignment).toBe("course");
    expect(comparison.isSameCourse).toBe(true);
    const northMost = Math.max(...path.map(([lat]) => lat));
    expect(northMost).toBeCloseTo(toLatLon({ x: 0, y: 300 }).lat, 4);
    expect(path[0][1]).toBeCloseTo(toLatLon({ x: 4000, y: 0 }).lon, 4);
    expect(path.at(-1)![1]).toBeCloseTo(toLatLon({ x: 6000, y: 0 }).lon, 4);
  });
});

const PB = "fixtures/Victoria Half 1:28:56 PB.fit";
const RVM_2026 = "fixtures/RVM Half 2026.fit";

it.skipIf(!existsSync(PB) || !existsSync(RVM_2026))("matches two halves on the same course by position", () => {
  const measured = (path: string) => {
    const bytes = readFileSync(path);
    const { track } = parseTrackFile(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return analyzeRace(track, "half", "watch").measuredTrack;
  };
  const reference = measured(PB);

  const comparison = buildComparison(reference, measured(RVM_2026), { name: "RVM 2026", label: "2026", referenceLabel: "2023" });

  expect(comparison.alignment).toBe("course");
  // 2026 finished 10 s behind the PB on course time.
  expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(10, 0);
  expect(comparisonTimeForSpan(comparison, reference[0].distanceM, reference.at(-1)!.distanceM)).toBeCloseTo(5342, -1);
});

describe("buildSharedStretchComparison", () => {
  /** A 10 km route: 4 km east, 3 km north, 3 km west. */
  const route = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 3000 },
    { x: 1000, y: 3000 },
  ];
  /** 3 km down its own trail from the south, joining the route at 4 km and following it to the finish. */
  const otherTrailIn = [{ x: 4000, y: -3000 }, ...route.slice(1)];
  const names = { name: "Other", label: "Other", referenceLabel: "This" };
  const reference = trackAlong(route, { secPerKm: 240 });
  // A slower runner whose watch reads 2% long.
  const other = trackAlong(otherTrailIn, { secPerKm: 300, watchScale: 1.02 });
  const shared = {
    reference: { startDistanceM: 4000, endDistanceM: 10_000 },
    comparison: { startDistanceM: 3060, endDistanceM: 9180 },
  };
  const comparison = buildSharedStretchComparison(reference, other, shared, names);

  it("lines the other race up only over the shared stretch, on the reference's axis", () => {
    expect(comparison.sharedRange!.startDistanceM).toBeCloseTo(4000, -1);
    expect(comparison.sharedRange!.endDistanceM).toBeCloseTo(10_000, -1);
    expect(comparison.aligned[0].distanceM).toBeCloseTo(4000, -1);
    expect(comparison.isSameCourse).toBe(true);
  });

  it("starts the gap at zero where the routes meet", () => {
    expect(comparison.delta[0].positionM).toBeCloseTo(4000, -1);
    expect(comparison.delta[0].deltaSec).toBeCloseTo(0, 0);
    // 6 km at 300 s/km against 240 s/km.
    expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(360, -1);
    expect(aheadAt(comparison, 10_000, 2400)).toBeCloseTo(360, -1);
  });

  it("has no running gap before the routes meet", () => {
    expect(aheadAt(comparison, 3000, 720)).toBeNull();
    expect(aheadAt(comparison, 5000, 1200)).not.toBeNull();
  });

  it("puts the gap on the reference's 50 m grid, where the chart reads it", () => {
    expect(comparison.delta.slice(0, -1).every((point) => point.positionM % 50 === 0)).toBe(true);
    expect(comparison.delta.at(-1)!.positionM).toBeCloseTo(10_000, -1);
  });

  it("times rows inside the shared stretch and leaves the rest untimed", () => {
    expect(comparisonTimeForSpan(comparison, 5000, 6000)).toBeCloseTo(300, 0);
    expect(comparisonTimeForSpan(comparison, 0, 1000)).toBeNull();
    expect(comparisonTimeForSpan(comparison, 3000, 5000)).toBeNull();
  });

  it("keeps the other race whole for the map, on its own clock", () => {
    expect(comparison.track).toBe(other);
    // 3 km in on the reference's shared road is 6 km into the other race, read 2% long.
    expect(comparisonDistanceAt(comparison, 7000)).toBeCloseTo(6120, -1);
  });
});
