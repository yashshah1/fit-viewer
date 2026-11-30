import { expect, it } from "vitest";
import { trackFromPace } from "./testTracks";
import { trackSplits, unitSplits } from "./unitSplits";

it("splits the race into whole km plus a labelled remainder", () => {
  const splits = unitSplits(trackFromPace(3130, (d) => (d < 1000 ? 300 : 240)), "km");

  expect(splits.map((s) => s.label)).toEqual(["Km 1", "Km 2", "Km 3", "Last 0.13 km"]);
  expect(splits[0].durationSec).toBeCloseTo(300, 6);
  expect(splits[1].durationSec).toBeCloseTo(240, 6);
  expect(splits[3].endDistanceM).toBe(3130);
});

it("splits by mile and ignores GPS overshoot at the finish", () => {
  const splits = unitSplits(trackFromPace(1609.344 * 2 + 2, () => 300, 1), "mi");
  expect(splits.map((s) => s.label)).toEqual(["Mile 1", "Mile 2"]);
});

it("times 400 m laps at the finish line, leaving a 5000's odd 200 m as the first row", () => {
  const splits = trackSplits(trackFromPace(5000, () => 220, 5), "400 m");

  expect(splits).toHaveLength(13);
  expect(splits.slice(0, 3).map((s) => s.label)).toEqual(["200 m", "600 m", "1000 m"]);
  expect(splits[0].durationSec).toBeCloseTo(44, 6);
  expect(splits[1].durationSec).toBeCloseTo(88, 6);
  expect(splits.at(-1)!.endDistanceM).toBe(5000);
});

it("counts km and mile track splits from the start", () => {
  const track = trackFromPace(5000, () => 220, 5);

  expect(trackSplits(track, "1 km").map((s) => s.label)).toEqual(["1000 m", "2000 m", "3000 m", "4000 m", "5000 m"]);
  expect(trackSplits(track, "Mile").map((s) => s.label)).toEqual(["1609 m", "3219 m", "4828 m", "5000 m"]);
});
