import { describe, expect, it } from "vitest";
import type { TrackPoint } from "@/lib/track";
import {
  compassPoint,
  formatConditions,
  isOpenMeteoResponse,
  openMeteoUrl,
  raceWindow,
  summarizeConditions,
  type OpenMeteoLocation,
  type RaceWindow,
} from "./raceWeather";

/** 2026-04-12 07:00 UTC, on the hour like Open-Meteo's timestamps. */
const SEVEN_AM_SEC = Date.UTC(2026, 3, 12, 7) / 1000;
const HOUR_MS = 3600 * 1000;

type Hour = { tempC: number; dewC?: number; windMps?: number; fromDeg?: number; rainMm?: number | null };

/** Hourly values from 07:00 on, one per entry. */
function location(hours: Hour[]): OpenMeteoLocation {
  return {
    hourly: {
      time: hours.map((_, index) => SEVEN_AM_SEC + index * 3600),
      temperature_2m: hours.map((hour) => hour.tempC),
      dew_point_2m: hours.map((hour) => hour.dewC ?? 5),
      wind_speed_10m: hours.map((hour) => hour.windMps ?? 0),
      wind_direction_10m: hours.map((hour) => hour.fromDeg ?? 0),
      precipitation: hours.map((hour) => (hour.rainMm === undefined ? 0 : hour.rainMm)),
    },
  };
}

function windowFrom(startHoursAfterSeven: number, finishHoursAfterSeven: number): RaceWindow {
  const sevenMs = SEVEN_AM_SEC * 1000;
  return {
    startMs: sevenMs + startHoursAfterSeven * HOUR_MS,
    finishMs: sevenMs + finishHoursAfterSeven * HOUR_MS,
    start: { lat: 48.4284, lon: -123.3656 },
    finish: { lat: 48.4201, lon: -123.3702 },
  };
}

describe("raceWindow", () => {
  const point = (elapsedSec: number, distanceM: number, position = true): TrackPoint => ({
    elapsedSec,
    distanceM,
    ...(position ? { lat: 48 + distanceM / 1e5, lon: -123 } : {}),
  });

  it("times the race from the first step to the finish, leaving out standing in the corral and after", () => {
    const startMs = Date.UTC(2026, 3, 12, 7);
    const track = [point(0, 0), point(300, 0), point(301, 3), point(4000, 21100), point(4600, 21100)];

    expect(raceWindow(track, startMs)).toEqual({
      startMs: startMs + 300 * 1000,
      finishMs: startMs + 4000 * 1000,
      start: { lat: 48, lon: -123 },
      finish: { lat: 48 + 21100 / 1e5, lon: -123 },
    });
  });

  it("can't place a race without GPS", () => {
    expect(raceWindow([point(0, 0, false), point(600, 2000, false)], 0)).toBeNull();
  });
});

describe("openMeteoUrl", () => {
  it("asks for the start and finish to about a kilometre, on the UTC dates the race spans", () => {
    const window = windowFrom(16, 18.5);
    const params = new URL(openMeteoUrl(window)).searchParams;

    expect(params.get("latitude")).toBe("48.43,48.42");
    expect(params.get("longitude")).toBe("-123.37,-123.37");
    expect(params.get("start_date")).toBe("2026-04-12");
    expect(params.get("end_date")).toBe("2026-04-13");
    expect(params.get("timeformat")).toBe("unixtime");
    expect(params.get("wind_speed_unit")).toBe("ms");
  });
});

describe("summarizeConditions", () => {
  it("reads the start's temperature at the start and the finish's at the finish, between hourly values", () => {
    const start = location([{ tempC: 6 }, { tempC: 8 }, { tempC: 10 }, { tempC: 12 }]);
    const finish = location([{ tempC: 7 }, { tempC: 9 }, { tempC: 11 }, { tempC: 13 }]);

    const conditions = summarizeConditions([start, finish], windowFrom(0.5, 2.25));

    expect(conditions?.startTempC).toBeCloseTo(7);
    expect(conditions?.finishTempC).toBeCloseTo(11.5);
  });

  it("averages the wind across north rather than through south", () => {
    const steady = location([
      { tempC: 8, windMps: 4, fromDeg: 350 },
      { tempC: 8, windMps: 4, fromDeg: 10 },
    ]);

    const conditions = summarizeConditions([steady, steady], windowFrom(0, 1))!;

    expect(conditions.windMps).toBeCloseTo(4);
    expect(compassPoint(conditions.windFromDeg!)).toBe("N");
  });

  it("names no direction for a wind that turned around during the race", () => {
    const turning = location([
      { tempC: 8, windMps: 4, fromDeg: 0 },
      { tempC: 8, windMps: 4, fromDeg: 0 },
      { tempC: 8, windMps: 4, fromDeg: 180 },
      { tempC: 8, windMps: 4, fromDeg: 180 },
    ]);

    expect(summarizeConditions([turning, turning], windowFrom(0, 3))?.windFromDeg).toBeNull();
  });

  it("counts only the share of each hour's rain that fell while racing", () => {
    // The 08:00 value fell 07:00–08:00 and the 09:00 value 08:00–09:00; the race ran 07:30–08:30.
    const rainy = location([{ tempC: 8 }, { tempC: 8, rainMm: 2 }, { tempC: 8, rainMm: 4 }, { tempC: 8, rainMm: 10 }]);

    expect(summarizeConditions([rainy, rainy], windowFrom(0.5, 1.5))?.precipitationMm).toBeCloseTo(3);
  });

  it("gives up when an hour the race needs is missing", () => {
    const gappy = location([{ tempC: 8 }, { tempC: 8, rainMm: null }]);

    expect(summarizeConditions([gappy, gappy], windowFrom(0, 1))).toBeNull();
  });
});

describe("isOpenMeteoResponse", () => {
  it("rejects Open-Meteo's error body", () => {
    expect(isOpenMeteoResponse({ error: true, reason: "Parameter 'start_date' is out of allowed range" })).toBe(false);
  });

  it("accepts one result per location", () => {
    const one = location([{ tempC: 8 }]);
    expect(isOpenMeteoResponse([one, one])).toBe(true);
  });
});

describe("formatConditions", () => {
  it("rounds to whole units and leaves out a change too small to show", () => {
    expect(
      formatConditions({ startTempC: 8.2, finishTempC: 7.9, dewPointC: 5.6, windMps: 4.6, windFromDeg: 225, precipitationMm: 0.04 }),
    ).toBe("8 °C · dew point 6 °C · wind 5 m/s from SW · dry");
  });

  it("shows a warming race, a shifting wind and rain", () => {
    expect(
      formatConditions({ startTempC: 8, finishTempC: 13, dewPointC: 6, windMps: 3, windFromDeg: null, precipitationMm: 2.34 }),
    ).toBe("8 → 13 °C · dew point 6 °C · wind 3 m/s variable · 2.3 mm rain");
  });

  it("calls a wind under half a metre per second calm", () => {
    expect(formatConditions({ startTempC: 8, finishTempC: 8, dewPointC: 6, windMps: 0.3, windFromDeg: 90, precipitationMm: 0 })).toContain(
      "calm",
    );
  });
});
