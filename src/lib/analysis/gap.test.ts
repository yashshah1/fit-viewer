import { describe, expect, it } from "vitest";
import { gradeAdjustedPace, gradeProfile, minettiCost } from "./gap";
import { trackFromPace } from "./testTracks";

const span = (startDistanceM: number, endDistanceM: number, startSec: number, endSec: number) => ({
  startDistanceM,
  endDistanceM,
  startSec,
  endSec,
});

describe("gradeAdjustedPace", () => {
  it("matches actual pace on flat ground", () => {
    const flat = trackFromPace(2000, () => 300).map((point) => ({ ...point, altitudeM: 50 }));
    expect(gradeAdjustedPace(gradeProfile(flat)!, span(0, 2000, 0, 600))).toBeCloseTo(300, 6);
  });

  it("credits a steady 5% climb with Minetti's extra energy cost", () => {
    const climb = trackFromPace(2000, () => 300).map((point) => ({ ...point, altitudeM: point.distanceM * 0.05 }));
    // Minetti: 4.685 J/kg/m at 5% vs 3.6 on the flat, so 5:00/km uphill is worth about 3:50/km.
    expect(gradeAdjustedPace(gradeProfile(climb)!, span(500, 1500, 150, 450))).toBeCloseTo(300 / (minettiCost(0.05) / 3.6), 1);
    expect(minettiCost(0.05)).toBeCloseTo(4.685, 3);
  });

  it("is unavailable without altitude", () => {
    expect(gradeProfile(trackFromPace(2000, () => 300))).toBeNull();
  });
});
