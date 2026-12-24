import { describe, expect, it } from "vitest";
import { forecastAvailability, forecastSlowdown, forecastUrl, forecastWindow, heatSlowdown, type RaceForecast } from "./raceForecast";

const START = { lat: 49.7012, lon: -123.1558 };
const FINISH = { lat: 49.7499, lon: -123.1 };
/** Vancouver in summer. */
const OFFSET_SEC = -7 * 3600;

/** Hourly from local midnight on 15 August, warming by a degree an hour. */
function warmingForecast(): RaceForecast {
  const midnightSec = Date.UTC(2026, 7, 15, 7) / 1000;
  const hours = Array.from({ length: 48 }, (_, hour) => hour);
  const location = {
    utc_offset_seconds: OFFSET_SEC,
    hourly: {
      time: hours.map((hour) => midnightSec + hour * 3600),
      temperature_2m: hours.map((hour) => 10 + hour),
      dew_point_2m: hours.map(() => 15),
      wind_speed_10m: hours.map(() => 1),
      wind_direction_10m: hours.map(() => 0),
      precipitation: hours.map(() => 0),
    },
  };
  return [location, location];
}

describe("heatSlowdown", () => {
  it("does nothing on a cool day", () => {
    expect(heatSlowdown(10, 5)).toBe(0);
  });

  it("follows the chart between its bands", () => {
    // 77 °F and 63 °F add up to 140, the top of the 2–3% band.
    expect(heatSlowdown(25, 17.222)).toBeCloseTo(0.03, 3);
    // 68 °F and 57 °F add up to 125, halfway through the 1–2% band.
    expect(heatSlowdown(20, 13.889)).toBeCloseTo(0.015, 3);
  });

  it("stops at the end of the chart", () => {
    expect(heatSlowdown(40, 30)).toBe(0.1);
  });
});

describe("forecastAvailability", () => {
  it("knows when a race's forecast opens", () => {
    expect(forecastAvailability("2026-08-15", "2026-08-01")).toEqual({ kind: "open" });
    expect(forecastAvailability("2026-08-16", "2026-08-01")).toEqual({ kind: "open" });
    expect(forecastAvailability("2026-08-17", "2026-08-01")).toEqual({ kind: "later", opensOn: "2026-08-02" });
    expect(forecastAvailability("2026-07-31", "2026-08-01")).toEqual({ kind: "passed" });
  });
});

describe("forecastUrl", () => {
  it("asks only for days that have a forecast, at rounded positions", () => {
    const url = new URL(forecastUrl(START, FINISH, "2026-08-15", "2026-08-01"));
    expect(url.searchParams.get("latitude")).toBe("49.70,49.75");
    expect(url.searchParams.get("start_date")).toBe("2026-08-15");
    expect(url.searchParams.get("end_date")).toBe("2026-08-16");
    expect(url.searchParams.get("timezone")).toBe("auto");
  });
});

describe("forecastSlowdown", () => {
  it("reads the start time as local to the course", () => {
    const forecast = warmingForecast();
    const window = forecastWindow(forecast, "2026-08-15T07:00", 6 * 3600, START, FINISH);
    expect(new Date(window.startMs).toISOString()).toBe("2026-08-15T14:00:00.000Z");
    const slowdownAt = forecastSlowdown(forecast, window);
    expect(slowdownAt(0)).toBeCloseTo(heatSlowdown(17, 15), 6);
    expect(slowdownAt(6 * 3600)).toBeCloseTo(heatSlowdown(23, 15), 6);
    expect(slowdownAt(6 * 3600)).toBeGreaterThan(slowdownAt(0));
  });

  it("counts hours past the forecast as cool", () => {
    const forecast = warmingForecast();
    const window = forecastWindow(forecast, "2026-08-16T20:00", 10 * 3600, START, FINISH);
    expect(forecastSlowdown(forecast, window)(9 * 3600)).toBe(0);
  });
});
