import { describe, expect, it } from "vitest";
import { averageTempC, coolPaceSecPerKm } from "./raceConditions";
import type { RaceConditions } from "./raceWeather";

const conditions = (startTempC: number, finishTempC: number, dewPointC: number): RaceConditions => ({
  startTempC,
  finishTempC,
  dewPointC,
  windMps: 0,
  windFromDeg: null,
  precipitationMm: 0,
});

describe("coolPaceSecPerKm", () => {
  it("leaves a cool race's pace alone", () => {
    // 50 °F and a 41 °F dew point add up to 91, below where heat starts to tell.
    expect(coolPaceSecPerKm(300, conditions(8, 12, 5))).toBe(300);
  });

  it("speeds up a hot race by what the heat cost", () => {
    // 25 °C over the race and an 18.3 °C dew point: 77 + 65 °F, just past the chart's 3% at 140.
    const hot = conditions(20, 30, 18.333);

    expect(averageTempC(hot)).toBe(25);
    expect(coolPaceSecPerKm(300, hot)).toBeCloseTo(300 / 1.033, 1);
  });
});
