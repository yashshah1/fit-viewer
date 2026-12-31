import { describe, expect, it } from "vitest";
import { defaultReplaySpeed } from "./replay";

describe("defaultReplaySpeed", () => {
  it("plays any race through in under a minute and a half", () => {
    const raceSecs = { beerMile: 12 * 60, fiveK: 25 * 60, half: 90 * 60, marathon: 3.5 * 3600, fiftyMiles: 13 * 3600 };

    expect(Object.values(raceSecs).map(defaultReplaySpeed)).toEqual([10, 30, 120, 300, 1200]);
    expect(Object.values(raceSecs).every((sec) => sec / defaultReplaySpeed(sec) < 90)).toBe(true);
  });
});
