import { describe, expect, it } from "vitest";
import type { TrackPoint } from "@/lib/track";
import { gaitTotals } from "./gait";

/** One point per second; each point gets the speed and cadence of the second leading up to it. */
function trackFromSeconds(totalSec: number, sensorsAt: (second: number) => { speedMps: number; cadenceSpm: number }) {
  const track: TrackPoint[] = [{ elapsedSec: 0, distanceM: 0 }];
  for (let second = 1; second <= totalSec; second++) {
    const { speedMps, cadenceSpm } = sensorsAt(second);
    track.push({ elapsedSec: second, distanceM: track[second - 1].distanceM + speedMps, cadenceSpm });
  }
  return track;
}

describe("gaitTotals", () => {
  it("adds up the watch's own run, walk and stand stretches", () => {
    const track = trackFromSeconds(10, () => ({ speedMps: 3, cadenceSpm: 170 }));
    const totals = gaitTotals(track, [
      { gait: "run", startSec: 0, endSec: 400 },
      { gait: "hike", startSec: 400, endSec: 700 },
      { gait: "stand", startSec: 700, endSec: 760 },
      { gait: "run", startSec: 760, endSec: 800 },
    ]);

    expect(totals).toEqual({ run: 440, hike: 300, stand: 60 });
  });

  it("falls back to cadence, smoothing over flickers and gaps in the readings", () => {
    const track = trackFromSeconds(760, (second) => {
      // A few slow steps in the middle of running are not a hike.
      if (second <= 300) return { speedMps: 3, cadenceSpm: second >= 100 && second < 105 ? 120 : 170 };
      // Hiking, with the watch logging cadence 0 every fourth second.
      if (second <= 600) return { speedMps: 1, cadenceSpm: second % 4 === 0 ? 0 : 110 };
      if (second <= 660) return { speedMps: 0, cadenceSpm: 0 };
      // Running again, with no cadence for the first 10 s.
      return { speedMps: 3, cadenceSpm: second <= 670 ? 0 : 170 };
    });

    expect(gaitTotals(track, [])).toEqual({ run: 400, hike: 300, stand: 60 });
  });

  it("is unknown without watch detection or cadence", () => {
    const track = trackFromSeconds(60, () => ({ speedMps: 3, cadenceSpm: 0 }));
    expect(gaitTotals(track, [])).toBeNull();
  });
});
