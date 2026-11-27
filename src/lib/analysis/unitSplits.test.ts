import { expect, it } from "vitest";
import { trackFromPace } from "./testTracks";
import { unitSplits } from "./unitSplits";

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
