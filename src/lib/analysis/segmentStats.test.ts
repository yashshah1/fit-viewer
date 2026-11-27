import { describe, expect, it } from "vitest";
import { gradeProfile } from "./gap";
import { segmentStats } from "./segmentStats";
import { trackFromPace } from "./testTracks";

describe("segmentStats", () => {
  const track = trackFromPace(2000, () => 300, 10).map((point, index) => ({
    ...point,
    altitudeM: point.distanceM < 1000 ? 100 + point.distanceM * 0.02 : 120,
    heartRateBpm: point.distanceM < 1000 ? 150 : 170,
    powerW: 250,
    cadenceSpm: index % 4 === 0 ? 0 : 180,
  }));
  const span = { startDistanceM: 0, endDistanceM: 1000, startSec: 0, endSec: 300 };

  it("averages sensors over the stretch and ignores zero cadence", () => {
    const stats = segmentStats(track, span, gradeProfile(track));

    expect(stats.avgHeartRateBpm).toBeCloseTo(150.2, 0);
    expect(stats.avgPowerW).toBe(250);
    expect(stats.avgCadenceSpm).toBe(180);
  });

  it("totals the climbing and credits it in GAP", () => {
    const stats = segmentStats(track, span, gradeProfile(track));

    // Only changes of more than 1 m count, so up to 1 m at the top of a climb goes uncounted.
    expect(stats.ascentM).toBeGreaterThan(19);
    expect(stats.ascentM).toBeLessThanOrEqual(20);
    expect(stats.gapPaceSecPerKm).toBeLessThan(300);
  });

  it("leaves stats empty when the file lacks the sensor", () => {
    const bare = trackFromPace(2000, () => 300);
    const stats = segmentStats(bare, span, gradeProfile(bare));

    expect(stats).toMatchObject({ gapPaceSecPerKm: undefined, avgHeartRateBpm: undefined, ascentM: undefined });
  });
});
