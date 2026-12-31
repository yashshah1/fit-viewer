import { describe, expect, it } from "vitest";
import { freeColorVar, MAX_RACES, RACE_COLOR_VARS } from "./raceColors";

describe("freeColorVar", () => {
  it("never hands out the open race's colour", () => {
    expect(freeColorVar([])).toBe("--chart-series-2");
  });

  it("reuses the colour of a race that was removed, leaving the others alone", () => {
    expect(freeColorVar(["--chart-series-2", "--chart-series-4"])).toBe("--chart-series-3");
  });

  it("runs out once every race has one", () => {
    expect(freeColorVar([...RACE_COLOR_VARS.slice(1)])).toBeUndefined();
    expect(MAX_RACES).toBe(6);
  });
});
