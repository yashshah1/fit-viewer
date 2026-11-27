import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace } from "@/lib/analysis/analyzeRace";
import { trackFromPace } from "@/lib/analysis/testTracks";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import { buildComparison, comparisonTimeForSpan } from "./comparison";

describe("buildComparison", () => {
  // No GPS, so these can't be matched by course and are lined up by distance.
  const reference = trackFromPace(5000, () => 300);
  const other = trackFromPace(4000, (d) => (d < 2000 ? 290 : 310));

  it("falls back to watch distance when the courses can't be matched", () => {
    const comparison = buildComparison(reference, other, "Other");

    expect(comparison.alignment).toBe("distance");
    expect(comparison.delta.at(-1)!.positionM).toBe(4000);
    expect(comparison.delta.find((point) => point.positionM === 2000)!.deltaSec).toBeCloseTo(-20, 6);
    expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(0, 6);
  });

  it("times any stretch the other race covered", () => {
    const comparison = buildComparison(reference, other, "Other");

    expect(comparisonTimeForSpan(comparison, 0, 1000)).toBeCloseTo(290, 6);
    expect(comparisonTimeForSpan(comparison, 3000, 4500)).toBeNull();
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

  const comparison = buildComparison(reference, measured(RVM_2026), "RVM 2026");

  expect(comparison.alignment).toBe("course");
  // 2026 finished 10 s behind the PB on course time.
  expect(comparison.delta.at(-1)!.deltaSec).toBeCloseTo(10, 0);
  expect(comparisonTimeForSpan(comparison, reference[0].distanceM, reference.at(-1)!.distanceM)).toBeCloseTo(5342, -1);
});
