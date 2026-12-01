import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace } from "@/lib/analysis/analyzeRace";
import { trackFromPace } from "@/lib/analysis/testTracks";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import { aheadAt, buildComparison, comparisonDistanceAt, comparisonPathBetween, comparisonTimeForSpan, differentCourseMessage } from "./comparison";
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

describe("differentCourseMessage", () => {
  const course = trackAlong([
    { x: 0, y: 0 },
    { x: 3000, y: 0 },
  ]);

  it("accepts the same course", () => {
    const beside = trackAlong([
      { x: 0, y: 6 },
      { x: 3000, y: 6 },
    ]);
    expect(differentCourseMessage(course, beside, "Last year")).toBeNull();
  });

  it("refuses a race that starts somewhere else", () => {
    const elsewhere = trackAlong([
      { x: 0, y: 5000 },
      { x: 3000, y: 5000 },
    ]);
    expect(differentCourseMessage(course, elsewhere, "Other race")).toBe("Other race isn't the same race: it starts 5.0 km from this race's start.");
  });

  it("refuses a run that covers only part of the course, whichever race is the reference", () => {
    const firstThird = trackAlong([
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ]);
    expect(differentCourseMessage(course, firstThird, "Short run")).toMatch(/^Short run isn't the same race: only \d+% of the route overlaps\.$/);
    expect(differentCourseMessage(firstThird, course, "Full course")).toMatch(/only \d+% of the route overlaps/);
  });

  it("can't vouch for a race without GPS", () => {
    expect(differentCourseMessage(course, trackFromPace(3000, () => 300), "Treadmill")).toMatch(/^Can't compare with Treadmill: one of the two has no GPS track/);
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

  expect(differentCourseMessage(reference, measured(RVM_2026), "RVM 2026")).toBeNull();
  expect(comparison.alignment).toBe("course");
  // 2026 finished 10 s behind the PB on course time.
  expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(10, 0);
  expect(comparisonTimeForSpan(comparison, reference[0].distanceM, reference.at(-1)!.distanceM)).toBeCloseTo(5342, -1);
});
