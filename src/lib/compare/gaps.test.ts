import { describe, expect, it } from "vitest";
import { makeSegment } from "@/lib/analysis/segment";
import { trackFromPace } from "@/lib/analysis/testTracks";
import { buildComparison } from "./comparison";
import { gapSec, gapTintPercent } from "./gaps";

describe("gapSec", () => {
  // 5:00 /km throughout, against 4:50 for 2 km and then 5:20.
  const reference = trackFromPace(4000, () => 300);
  const other = trackFromPace(4000, (distanceM) => (distanceM < 2000 ? 290 : 320));
  const comparison = buildComparison(reference, other, { name: "Other", label: "Other", referenceLabel: "This" });
  const km = (number: number) =>
    makeSegment(`km-${number}`, `Km ${number}`, "splits", {
      startDistanceM: (number - 1) * 1000,
      endDistanceM: number * 1000,
      startSec: (number - 1) * 300,
      endSec: number * 300,
    });

  it("gives what was won or lost over the row alone", () => {
    expect(gapSec(comparison, km(1), "split")).toBeCloseTo(-10, 6);
    expect(gapSec(comparison, km(3), "split")).toBeCloseTo(20, 6);
  });

  it("adds up from the start when running", () => {
    expect(gapSec(comparison, km(2), "running")).toBeCloseTo(-20, 6);
    expect(gapSec(comparison, km(4), "running")).toBeCloseTo(20, 6);
  });

  it("has nothing to say about a row that covers no distance", () => {
    const beer = makeSegment("beer", "Beer 1", "beerMile", { startDistanceM: 0, endDistanceM: 0, startSec: 0, endSec: 60 });

    expect(gapSec(comparison, beer, "split")).toBeNull();
  });
});

describe("gapTintPercent", () => {
  it("deepens with the gap and leaves a tie plain", () => {
    expect(gapTintPercent(0.3, 20)).toBe(0);
    expect(gapTintPercent(-20, 20)).toBe(42);
    expect(gapTintPercent(10, 20)).toBeGreaterThan(gapTintPercent(2, 20));
  });
});
