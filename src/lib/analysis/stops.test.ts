import { describe, expect, it } from "vitest";
import type { TrackPoint } from "@/lib/track";
import { movingSec, stopSegments } from "./stops";

/** One point per second, moving at each stretch's speed in turn. */
function trackFromStretches(stretches: [durationSec: number, speedMps: number][]): TrackPoint[] {
  const track: TrackPoint[] = [{ elapsedSec: 0, distanceM: 0 }];
  for (const [durationSec, speedMps] of stretches) {
    for (let second = 0; second < durationSec; second++) {
      const previous = track[track.length - 1];
      track.push({ elapsedSec: previous.elapsedSec + 1, distanceM: previous.distanceM + speedMps });
    }
  }
  return track;
}

describe("stops", () => {
  const track = trackFromStretches([
    [600, 3],
    [90, 0],
    [600, 3],
    [30, 0],
    [300, 3],
    [40, 0],
    [5, 2],
    [40, 0],
    [300, 3],
  ]);

  it("lists stops of a minute or more, merging pauses a few seconds apart", () => {
    const stops = stopSegments(track, "km");

    expect(stops.map((stop) => [stop.label, stop.durationSec])).toEqual([
      ["Stop at km 1.8", 90],
      ["Stop at km 4.5", 85],
    ]);
    expect(stops[0].startSec).toBe(600);
    expect(stops[0].group).toBe("stops");
  });

  it("takes every stopped second, however short, out of moving time", () => {
    expect(movingSec(track)).toBe(2005 - 90 - 30 - 40 - 40);
  });

  it("trusts the watch's speed over distance that drifts while standing", () => {
    const drifting = trackFromStretches([
      [300, 3],
      [120, 0.5],
      [300, 3],
    ]).map((point) => ({ ...point, speedMps: point.elapsedSec > 300 && point.elapsedSec <= 420 ? 0 : 3 }));

    expect(stopSegments(drifting, "km").map((stop) => stop.durationSec)).toEqual([120]);
    expect(movingSec(drifting)).toBe(600);
  });
});
