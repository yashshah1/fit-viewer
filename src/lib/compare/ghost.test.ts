import { describe, expect, it } from "vitest";
import { gradeProfile } from "@/lib/analysis/gap";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import { trackFromPace } from "@/lib/analysis/testTracks";
import { ghostTrack } from "./ghost";

describe("ghostTrack", () => {
  const flat = trackFromPace(10000, () => 300).map((point) => ({ ...point, altitudeM: 20, heartRateBpm: 170 }));

  it("runs even pace to the target time and knows nothing about heart rate", () => {
    const ghost = ghostTrack(flat, { targetSec: 2400, strategy: "even-pace", negativeSplitSec: 0 }, null);

    expect(ghost.at(-1)!.elapsedSec).toBeCloseTo(2400, 6);
    expect(timeAtDistance(ghost, 5000)).toBeCloseTo(1200, 6);
    expect(ghost[0].heartRateBpm).toBeUndefined();
  });

  it("runs the second half faster by the planned margin", () => {
    const ghost = ghostTrack(flat, { targetSec: 2400, strategy: "negative-split", negativeSplitSec: 60 }, null);

    expect(timeAtDistance(ghost, 5000)).toBeCloseTo(1230, 6);
    expect(ghost.at(-1)!.elapsedSec).toBeCloseTo(2400, 6);
  });

  it("spends more of the target on climbs when holding even effort", () => {
    // Climb for the first half, then flat.
    const hilly = flat.map((point) => ({ ...point, altitudeM: Math.min(point.distanceM, 5000) * 0.05 }));
    const ghost = ghostTrack(hilly, { targetSec: 2400, strategy: "even-effort", negativeSplitSec: 0 }, gradeProfile(hilly));

    expect(timeAtDistance(ghost, 5000)).toBeGreaterThan(1300);
    expect(ghost.at(-1)!.elapsedSec).toBeCloseTo(2400, 6);
  });
});
