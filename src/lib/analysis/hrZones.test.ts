import { describe, expect, it } from "vitest";
import type { TrackPoint } from "@/lib/track";
import { zoneTimesByTerrain } from "./hrZones";

const BOUNDARIES_BPM = [120, 140, 160];

/** One point per second at the given heart rates. */
function trackWithHeartRates(heartRatesBpm: (number | undefined)[]): TrackPoint[] {
  return heartRatesBpm.map((heartRateBpm, second) => ({ elapsedSec: second, distanceM: second * 3, heartRateBpm }));
}

const span = (startSec: number, endSec: number) => ({ startSec, endSec, startDistanceM: 0, endDistanceM: 0 });

describe("zoneTimesByTerrain", () => {
  it("puts a reading on a boundary in the zone above", () => {
    const times = zoneTimesByTerrain(trackWithHeartRates([100, 119, 120, 139, 140, 160, 175]), BOUNDARIES_BPM, [], []);

    expect(times!.other).toEqual([1, 2, 1, 2]);
  });

  it("splits each second by the terrain it was spent on", () => {
    const track = trackWithHeartRates([130, 130, 150, 150, 150, 130, 130]);

    const times = zoneTimesByTerrain(track, BOUNDARIES_BPM, [span(1, 4)], [span(4, 6)]);

    expect(times).toEqual({
      climbs: [0, 0, 3, 0],
      descents: [0, 2, 0, 0],
      other: [0, 1, 0, 0],
    });
  });

  it("is unavailable without zones or heart rate", () => {
    expect(zoneTimesByTerrain(trackWithHeartRates([130, 130]), [], [], [])).toBeNull();
    expect(zoneTimesByTerrain(trackWithHeartRates([undefined, undefined]), BOUNDARIES_BPM, [], [])).toBeNull();
  });
});
