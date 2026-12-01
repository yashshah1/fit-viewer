import { describe, expect, it } from "vitest";
import { withCalories } from "./calories";
import { gradeProfile } from "./gap";
import { makeSegment, type Segment } from "./segment";
import { trackFromPace } from "./testTracks";
import { unitSplits } from "./unitSplits";

const sum = (segments: Segment[]) => segments.reduce((total, segment) => total + (segment.caloriesKcal ?? 0), 0);

describe("withCalories", () => {
  const flatTrack = trackFromPace(3000, () => 300, 10).map((point) => ({ ...point, altitudeM: 100 }));

  it("shares the watch's total across splits in proportion to power", () => {
    const track = flatTrack.map((point) => ({ ...point, powerW: point.distanceM <= 1000 ? 400 : 200 }));
    const splits = withCalories(unitSplits(track, "km"), track, gradeProfile(track), 300);

    expect(sum(splits)).toBeCloseTo(300, 6);
    expect(splits[0].caloriesKcal).toBeCloseTo(150, 0);
    expect(splits[1].caloriesKcal).toBeCloseTo(75, 0);
  });

  it("fills a stretch with no power from its distance, at the rate of the powered stretches", () => {
    // The watch read 0 W over the last km while the runner kept the same pace on the same ground.
    const track = flatTrack.map((point) => ({ ...point, powerW: point.distanceM <= 2000 ? 250 : 0 }));
    const splits = withCalories(unitSplits(track, "km"), track, gradeProfile(track), 300);

    expect(splits.map((split) => split.caloriesKcal)).toEqual(splits.map(() => expect.closeTo(100, 0)));
  });

  it("charges a climb more than flat ground when the file has no power", () => {
    const track = trackFromPace(2000, () => 300, 10).map((point) => ({
      ...point,
      altitudeM: point.distanceM < 1000 ? 100 : 100 + (point.distanceM - 1000) * 0.1,
    }));
    const [flat, climb] = withCalories(unitSplits(track, "km"), track, gradeProfile(track), 200);

    expect(climb.caloriesKcal).toBeGreaterThan(flat.caloriesKcal ?? Infinity);
    expect((flat.caloriesKcal ?? 0) + (climb.caloriesKcal ?? 0)).toBeCloseTo(200, 6);
  });

  it("doesn't credit a reading's power to the auto-pause before it", () => {
    const paused = flatTrack.map((point) => ({
      ...point,
      elapsedSec: point.distanceM <= 1000 ? point.elapsedSec : point.elapsedSec + 600,
      powerW: 250,
    }));
    const halves = [
      makeSegment("a", "a", "splits", { startDistanceM: 0, endDistanceM: 1000, startSec: 0, endSec: 300 }),
      makeSegment("b", "b", "splits", { startDistanceM: 1000, endDistanceM: 3000, startSec: 300, endSec: 1500 }),
    ];
    const [first, rest] = withCalories(halves, paused, gradeProfile(paused), 300);

    // The reading after the pause still counts for up to 10 s; counted for all 600 s, the first km would get 50.
    expect(first.caloriesKcal).toBeGreaterThan(98);
    expect(rest.caloriesKcal).toBeLessThan(202);
  });

  it("leaves the rows alone when the watch recorded no calories", () => {
    const splits = unitSplits(flatTrack, "km");

    expect(withCalories(splits, flatTrack, gradeProfile(flatTrack), undefined)).toBe(splits);
  });
});
