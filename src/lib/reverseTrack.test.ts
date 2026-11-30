import { describe, expect, it } from "vitest";
import { reversedTrack } from "./reverseTrack";

describe("reversedTrack", () => {
  it("plays a race backwards, counting distance and time back from the finish", () => {
    const track = [
      { elapsedSec: 10, distanceM: 5, heartRateBpm: 120 },
      { elapsedSec: 70, distanceM: 205, heartRateBpm: 150 },
      { elapsedSec: 110, distanceM: 305, heartRateBpm: 170 },
    ];

    expect(reversedTrack(track)).toEqual([
      { elapsedSec: 10, distanceM: 5, heartRateBpm: 170 },
      { elapsedSec: 50, distanceM: 105, heartRateBpm: 150 },
      { elapsedSec: 110, distanceM: 305, heartRateBpm: 120 },
    ]);
  });

  it("reverses a course line from a GPX file, whose times are all zero", () => {
    const course = [
      { elapsedSec: 0, distanceM: 0, lat: 48.0, lon: -123.0 },
      { elapsedSec: 0, distanceM: 400, lat: 48.0, lon: -122.995 },
      { elapsedSec: 0, distanceM: 1000, lat: 48.005, lon: -122.995 },
    ];

    expect(reversedTrack(course)).toEqual([
      { elapsedSec: 0, distanceM: 0, lat: 48.005, lon: -122.995 },
      { elapsedSec: 0, distanceM: 600, lat: 48.0, lon: -122.995 },
      { elapsedSec: 0, distanceM: 1000, lat: 48.0, lon: -123.0 },
    ]);
  });

  it("gives back the original when reversed twice, and leaves the input alone", () => {
    const track = [
      { elapsedSec: 0, distanceM: 0 },
      { elapsedSec: 30, distanceM: 90 },
      { elapsedSec: 100, distanceM: 400 },
    ];
    const copy = structuredClone(track);

    expect(reversedTrack(reversedTrack(track))).toEqual(track);
    expect(track).toEqual(copy);
  });

  it("leaves an empty track alone", () => {
    expect(reversedTrack([])).toEqual([]);
  });
});
