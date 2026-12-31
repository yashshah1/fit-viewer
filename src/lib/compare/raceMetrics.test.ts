import { describe, expect, it } from "vitest";
import type { RaceConditions } from "@/lib/weather/raceWeather";
import { bestValue, RACE_METRICS, type RaceMetricKey } from "./raceMetrics";
import type { RaceSummary } from "./raceSummary";

const metric = (key: RaceMetricKey) => RACE_METRICS.find((candidate) => candidate.key === key)!;
const summary = { totalSec: 5400, paceSecPerKm: 256, gapPaceSecPerKm: 250 } as RaceSummary;
const hot: RaceConditions = { startTempC: 24, finishTempC: 28, dewPointC: 18, windMps: 1, windFromDeg: null, precipitationMm: 0 };

describe("adjusted pace", () => {
  it("takes the heat out of the grade-adjusted pace", () => {
    expect(metric("adjustedPace").value(summary, hot)).toBeLessThan(250);
    expect(metric("adjustedPace").value({ ...summary, gapPaceSecPerKm: undefined }, hot)).toBeLessThan(256);
  });

  it("waits for the weather rather than calling a race cool", () => {
    expect(metric("adjustedPace").value(summary, undefined)).toBeUndefined();
    expect(metric("adjustedPace").value(summary, "unavailable")).toBeUndefined();
  });
});

describe("trend ticks", () => {
  it("fall on whole seconds of the pace being shown", () => {
    // 4:10 to 4:30 per km is about 6:42 to 7:15 per mile.
    const { trendTicks, format } = metric("pace");

    expect(trendTicks!(250, 270, 3, "km").map((tick) => format(tick, "km"))).toEqual(["4:10", "4:20", "4:30"]);
    expect(trendTicks!(250, 270, 3, "mi").map((tick) => format(tick, "mi"))).toEqual(["6:45", "7:00"]);
  });
});

describe("bestValue", () => {
  it("picks the lowest pace and the most metres per beat", () => {
    expect(bestValue(metric("pace"), [260, undefined, 250])).toBe(250);
    expect(bestValue(metric("metresPerBeat"), [1.2, 1.4])).toBe(1.4);
  });

  it("finds nothing best in heart rate, or in one race alone", () => {
    expect(bestValue(metric("heartRate"), [150, 160])).toBeUndefined();
    expect(bestValue(metric("time"), [5400, undefined])).toBeUndefined();
  });
});
