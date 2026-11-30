import { describe, expect, it } from "vitest";
import { cropRace, croppedTrack } from "./cropRace";

const track = [
  { elapsedSec: 0, distanceM: 0, heartRateBpm: 120 },
  { elapsedSec: 100, distanceM: 400, heartRateBpm: 140 },
  { elapsedSec: 200, distanceM: 800, heartRateBpm: 150 },
  { elapsedSec: 300, distanceM: 1200, heartRateBpm: 160 },
  { elapsedSec: 400, distanceM: 1600, heartRateBpm: 170 },
];

describe("croppedTrack", () => {
  it("keeps the samples in the range and counts distance and time from the first of them", () => {
    expect(croppedTrack(track, { startDistanceM: 400, endDistanceM: 1200 })).toEqual([
      { elapsedSec: 0, distanceM: 0, heartRateBpm: 140 },
      { elapsedSec: 100, distanceM: 400, heartRateBpm: 150 },
      { elapsedSec: 200, distanceM: 800, heartRateBpm: 160 },
    ]);
  });

  it("is empty when no sample falls in the range", () => {
    expect(croppedTrack(track, { startDistanceM: 5000, endDistanceM: 6000 })).toEqual([]);
  });
});

describe("cropRace", () => {
  const race = {
    track,
    startMs: 1_000_000,
    laps: [
      { startSec: 0, endSec: 150 },
      { startSec: 150, endSec: 300 },
      { startSec: 300, endSec: 400 },
    ],
    gaitSpans: [{ startSec: 0, endSec: 400, gait: "run" as const }],
    hrZoneBoundariesBpm: [130, 150],
    name: "Marathon",
  };

  it("moves the clock start to the crop and trims laps and gait to it", () => {
    const cropped = cropRace(race, { startDistanceM: 400, endDistanceM: 1200 });

    expect(cropped.startMs).toBe(1_100_000);
    expect(cropped.track[0]).toEqual({ elapsedSec: 0, distanceM: 0, heartRateBpm: 140 });
    // The first lap loses its first 100 s, the second fits, and the third falls outside.
    expect(cropped.laps).toEqual([
      { startSec: 0, endSec: 50 },
      { startSec: 50, endSec: 200 },
    ]);
    expect(cropped.gaitSpans).toEqual([{ startSec: 0, endSec: 200, gait: "run" }]);
  });

  it("keeps the rest of the race, such as its name and heart-rate zones", () => {
    const cropped = cropRace(race, { startDistanceM: 400, endDistanceM: 1200 });

    expect(cropped.name).toBe("Marathon");
    expect(cropped.hrZoneBoundariesBpm).toEqual([130, 150]);
  });
});
